import { NATURAL_PITCHES } from "@/constants/musical-keys";
import type { SheetEvent, SheetMeasure, SheetPitch } from "@/lib/sheet/types";
import { buildPerformanceTimeline, type PerformanceMeasureOccurrence, type PerformanceTimeline } from "@/lib/sheet/performance-timeline";
import { createSheetTransposer, type SheetTransposition } from "@/lib/sheet/transpose";

export const MIN_PLAYBACK_BPM = 40;
export const MAX_PLAYBACK_BPM = 220;
export const DEFAULT_PLAYBACK_BPM = 90;

const GRACE_SECONDS = 0.075;
const SCHEDULE_AHEAD_SECONDS = 0.1;
const SCORE_LOOKAHEAD_SECONDS = 1;
const SCHEDULE_INTERVAL_MS = 25;
const MAX_TIMEOUT_MS = 2_147_483_647;
const MAX_OSCILLATORS = 512;
const MAX_QUEUED_VOICES = MAX_OSCILLATORS * 2;
// Small scores can schedule every voice at once on the audio clock.
const MAX_EAGER_NOTES = 256;
const MAX_PERFORMANCE_NOTES = 200_000;
const TIE_TIMING_EPSILON = 1e-7;

function midiForPitch(pitch: SheetPitch): number {
  // In the sheet model C4 is octave 4, and MIDI C4 is 60.
  return 12 + pitch.octave * 12 + NATURAL_PITCHES[pitch.step] + pitch.alter;
}

function frequencyForPitch(pitch: SheetPitch): number {
  return 440 * 2 ** ((midiForPitch(pitch) - 69) / 12);
}

function boundedBpm(bpm: number): number {
  const value = Number.isFinite(bpm) ? bpm : DEFAULT_PLAYBACK_BPM;
  return Math.min(MAX_PLAYBACK_BPM, Math.max(MIN_PLAYBACK_BPM, value));
}

function graceGroup(event: SheetEvent): string {
  return JSON.stringify([event.staff, event.voice, event.onset]);
}

type EventCue = {
  event: SheetEvent;
  start: number;
  end: number;
};
type PlaybackNote = { start: number; end: number; frequency: number };
type PlaybackVoice = { oscillator: OscillatorNode; gain: GainNode };

export interface ScorePlaybackOptions {
  streaming?: boolean;
  useWorklet?: boolean;
  timeline?: PerformanceTimeline;
}

const workletModules = new WeakMap<AudioContext, Promise<boolean>>();

export function needsScorePlaybackWorklet(timeline: PerformanceTimeline): boolean {
  let count = 0;
  return timeline.events.some(({ event }) => (count += event.pitches.length) > MAX_EAGER_NOTES);
}

export function prepareScorePlaybackWorklet(context: AudioContext): Promise<boolean> {
  if (!context.audioWorklet || typeof AudioWorkletNode === "undefined") return Promise.resolve(false);
  const previous = workletModules.get(context);
  if (previous) return previous;
  const loaded = context.audioWorklet.addModule("/audio/sheet-playback-worklet.js").then(
    () => true,
    () => {
      workletModules.delete(context);
      return false;
    },
  );
  workletModules.set(context, loaded);
  return loaded;
}

function timedEvents(
  events: readonly SheetEvent[],
  startTime: number,
  secondsPerBeat: number,
): EventCue[] {
  const graceCounts = new Map<string, number>();
  const gracePlayed = new Map<string, number>();
  for (const event of events) {
    if (event.duration === 0 && event.pitches.length) {
      const group = graceGroup(event);
      graceCounts.set(group, (graceCounts.get(group) ?? 0) + 1);
    }
  }
  return events.map((event) => {
    const onset = startTime + event.onset * secondsPerBeat;
    let start = onset;
    let end = onset + event.duration * secondsPerBeat;
    if (event.duration === 0 && event.pitches.length) {
      const group = graceGroup(event);
      const count = graceCounts.get(group) ?? 1;
      const index = gracePlayed.get(group) ?? 0;
      const length = GRACE_SECONDS / count;
      start = onset - (count - index) * length;
      end = onset - (count - index - 1) * length;
      gracePlayed.set(group, index + 1);
    }
    return { event, start, end };
  });
}

function peakPolyphony(notes: readonly PlaybackNote[]): number {
  const edges = notes.flatMap(({ start, end }) => [
    { time: start, change: 1 }, { time: end, change: -1 },
  ]).sort((a, b) => a.time - b.time || a.change - b.change);
  let simultaneous = 0;
  let peak = 1;
  for (const { change } of edges) {
    simultaneous += change;
    peak = Math.max(peak, simultaneous);
  }
  return peak;
}

function scheduleVoice(
  context: AudioContext,
  voices: Set<PlaybackVoice>,
  { frequency, start, end }: PlaybackNote,
  volume: number,
) {
  const duration = end - start;
  const attack = Math.min(0.012, duration * 0.2);
  const release = Math.min(0.04, duration * 0.3);
  const gain = context.createGain();
  const oscillator = context.createOscillator();
  const voice = { oscillator, gain };
  voices.add(voice);
  oscillator.onended = () => {
    voices.delete(voice);
    oscillator.disconnect();
    gain.disconnect();
  };
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + attack);
  gain.gain.setValueAtTime(volume, end - release);
  gain.gain.linearRampToValueAtTime(0, end);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(end);
}

function stopVoices(voices: Set<PlaybackVoice>) {
  for (const { oscillator, gain } of voices) {
    oscillator.onended = null;
    try { oscillator.stop(); } catch { /* the oscillator may not have started */ }
    oscillator.disconnect();
    gain.disconnect();
  }
  voices.clear();
}

/** Schedule the supplied measure once on an already-running AudioContext. */
export function startMeasurePlayback(
  context: AudioContext,
  events: readonly SheetEvent[],
  bpm: number,
  transposition?: SheetTransposition,
): { stop(): void; getActiveEventIds(): string[]; isFinished(): boolean } {
  if (events.reduce((count, event) => count + event.pitches.length, 0) > MAX_OSCILLATORS) {
    throw new RangeError("Ô nhịp có quá nhiều nốt để phát cùng một lượt. Hãy chọn một khuông hoặc bè.");
  }

  const startTime = context.currentTime + SCHEDULE_AHEAD_SECONDS;
  const cues = timedEvents(events, startTime, 60 / boundedBpm(bpm));
  const sounded = cues.filter(({ event }) => event.pitches.length);
  const finishTime = cues.reduce((end, cue) => Math.max(end, cue.end), startTime);
  const transpose = createSheetTransposer(transposition);
  const notes = sounded.flatMap(({ event, start, end }) =>
    event.pitches.map((pitch) => ({ start, end, frequency: frequencyForPitch(transpose(pitch)) })));
  const volume = Math.min(0.16, 0.75 / peakPolyphony(notes));
  const voices = new Set<PlaybackVoice>();
  let stopped = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    stopVoices(voices);
  };

  try {
    for (const note of notes) scheduleVoice(context, voices, note, volume);
  } catch (error) {
    stop();
    throw error;
  }

  return {
    stop,
    getActiveEventIds() {
      if (stopped) return [];
      const now = context.currentTime;
      return sounded.filter(({ start, end }) => now >= start && now < end).map(({ event }) => event.id);
    },
    isFinished() {
      return stopped || context.currentTime >= finishTime;
    },
  };
}

function scoreNotes(cues: readonly EventCue[], transpose: (pitch: SheetPitch) => SheetPitch): PlaybackNote[] {
  const notes: PlaybackNote[] = [];
  let pitchCount = 0;
  const openTies = new Map<string, PlaybackNote>();
  for (const { event, start, end } of cues) {
    for (const pitch of event.pitches) {
      if (++pitchCount > MAX_PERFORMANCE_NOTES) throw new RangeError("Bản nhạc có quá nhiều nốt sau khi tính các lượt lặp.");
      const note = { start, end, frequency: frequencyForPitch(transpose(pitch)) };
      if (!pitch.tie || event.duration === 0) {
        notes.push(note);
        continue;
      }
      const key = JSON.stringify([event.staff, event.voice, pitch.step, pitch.alter, pitch.octave]);
      const previous = openTies.get(key);
      if (pitch.tie !== "start" && previous && Math.abs(previous.end - start) <= TIE_TIMING_EPSILON) {
        previous.end = end;
        if (pitch.tie === "stop") openTies.delete(key);
        continue;
      }
      notes.push(note);
      if (pitch.tie === "stop") openTies.delete(key);
      else openTies.set(key, note);
    }
  }
  return notes;
}

/** Play the measures in order on an already-running AudioContext. */
export function startScorePlayback(
  context: AudioContext,
  measures: readonly SheetMeasure[],
  bpm: number,
  transposition?: SheetTransposition,
  options: ScorePlaybackOptions = {},
): {
  stop(): void;
  getActiveEventIds(): string[];
  isFinished(): boolean;
  getMeasureIndex(): number;
  getPlaybackPosition(): { measureIndex: number; occurrenceIndex: number; pass: number };
  getError(): Error | null;
} {
  const secondsPerBeat = 60 / boundedBpm(bpm);
  const timeline = options.timeline ?? buildPerformanceTimeline(measures);
  const measureDisplayStarts: number[] = [];
  const displayOccurrences: PerformanceMeasureOccurrence[] = [];
  const cues: EventCue[] = [];
  for (const occurrence of timeline.measures) {
    const measure = measures[occurrence.measureIndex];
    const measureStart = occurrence.startBeat * secondsPerBeat;
    let displayStart = measureStart;
    for (const cue of timedEvents(measure.events, measureStart, secondsPerBeat)) {
      if (!cue.event.pitches.length) continue;
      cues.push(cue);
      displayStart = Math.min(displayStart, cue.start);
    }
    // A leading grace cue sounds before its bar's principal notes.
    measureDisplayStarts.push(Math.max(measureDisplayStarts.at(-1) ?? -Infinity, displayStart));
    displayOccurrences.push(occurrence);
  }
  cues.sort((a, b) => a.start - b.start);
  const notes = scoreNotes(cues, createSheetTransposer(transposition));
  const peak = peakPolyphony(notes);
  if (peak > MAX_OSCILLATORS) {
    throw new RangeError("Bản nhạc có quá nhiều nốt ngân đồng thời. Hãy chọn một khuông hoặc bè.");
  }

  const volume = Math.min(0.16, 0.75 / peak);
  const useWorklet = !options.streaming && options.useWorklet && notes.length > MAX_EAGER_NOTES;
  const packed = useWorklet ? new Float64Array(notes.length * 3) : null;
  if (packed) for (const [index, note] of notes.entries()) {
    const slot = index * 3;
    packed[slot] = Math.round(note.start * context.sampleRate);
    packed[slot + 1] = Math.round(note.end * context.sampleRate);
    packed[slot + 2] = note.frequency;
  }
  const startTime = context.currentTime + (measures.length ? SCHEDULE_AHEAD_SECONDS : 0);
  const finishTime = startTime + timeline.totalBeats * secondsPerBeat;
  const voices = new Set<PlaybackVoice>();
  const activeCues = new Set<EventCue>();
  let nextNote = 0;
  let nextCue = 0;
  let stopped = false;
  let error: Error | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let audioWorklet: AudioWorkletNode | null = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    stopVoices(voices);
    activeCues.clear();
    if (audioWorklet) {
      audioWorklet.onprocessorerror = null;
      audioWorklet.disconnect();
      audioWorklet.port.close();
    }
  };

  function schedule() {
    const now = context.currentTime;
    if (stopped || now >= finishTime) return;
    // A separate lookahead keeps bar transitions on the audio clock during UI stalls.
    const horizon = now + SCORE_LOOKAHEAD_SECONDS;
    while (nextNote < notes.length && voices.size < MAX_QUEUED_VOICES && startTime + notes[nextNote].start <= horizon) {
      const note = notes[nextNote++];
      const end = startTime + note.end;
      if (end > now) {
        scheduleVoice(context, voices, { frequency: note.frequency, start: Math.max(startTime + note.start, now), end }, volume);
      }
    }
    if (nextNote === notes.length) return;
    const untilLookaheadMs = (startTime + notes[nextNote].start - horizon) * 1000;
    const delay = Math.min(MAX_TIMEOUT_MS, Math.max(SCHEDULE_INTERVAL_MS, untilLookaheadMs + SCHEDULE_INTERVAL_MS));
    timer = setTimeout(() => {
      try {
        schedule();
      } catch (cause) {
        error = cause instanceof Error ? cause : new Error(String(cause));
        stop();
      }
    }, delay);
  }

  function occurrenceAtNow(): PerformanceMeasureOccurrence | null {
    if (!measureDisplayStarts.length) return null;
    const now = context.currentTime;
    let low = 0;
    let high = measureDisplayStarts.length;
    while (low < high) {
      const middle = low + Math.floor((high - low) / 2);
      if (now < startTime + measureDisplayStarts[middle]) high = middle;
      else low = middle + 1;
    }
    return displayOccurrences[Math.max(0, Math.min(displayOccurrences.length - 1, low - 1))] ?? null;
  }

  try {
    if (!options.streaming && notes.length <= MAX_EAGER_NOTES) {
      for (const note of notes) {
        scheduleVoice(context, voices, {
          frequency: note.frequency,
          start: startTime + note.start,
          end: startTime + note.end,
        }, volume);
      }
    } else if (packed) {
      try {
        audioWorklet = new AudioWorkletNode(context, "sheet-score-processor", {
          numberOfInputs: 0,
          outputChannelCount: [1],
          processorOptions: { origin: Math.round(startTime * context.sampleRate), notes: packed, volume },
        });
        audioWorklet.onprocessorerror = () => {
          error = new Error("Lỗi xử lý âm thanh của bản nhạc.");
          stop();
        };
        audioWorklet.connect(context.destination);
      } catch {
        audioWorklet?.disconnect();
        audioWorklet?.port.close();
        audioWorklet = null;
        schedule();
      }
    } else {
      schedule();
    }
  } catch (error) {
    stop();
    throw error;
  }

  return {
    stop,
    getActiveEventIds() {
      if (stopped) return [];
      const now = context.currentTime;
      for (; nextCue < cues.length && startTime + cues[nextCue].start <= now; nextCue++) {
        if (now < startTime + cues[nextCue].end) activeCues.add(cues[nextCue]);
      }
      for (const cue of activeCues) {
        if (now >= startTime + cue.end) activeCues.delete(cue);
      }
      return Array.from(new Set(Array.from(activeCues, ({ event }) => event.id)));
    },
    isFinished() {
      return stopped || context.currentTime >= finishTime;
    },
    getMeasureIndex() {
      return occurrenceAtNow()?.measureIndex ?? -1;
    },
    getPlaybackPosition() {
      const occurrence = occurrenceAtNow();
      if (!occurrence) return { measureIndex: -1, occurrenceIndex: -1, pass: 1 };
      return {
        measureIndex: occurrence.measureIndex,
        occurrenceIndex: occurrence.occurrenceIndex,
        pass: occurrence.pass,
      };
    },
    getError() {
      return error;
    },
  };
}
