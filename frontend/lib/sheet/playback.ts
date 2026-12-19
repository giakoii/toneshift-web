import type { SheetEvent, SheetMeasure, SheetPitch } from "@/lib/sheet/types";
import { transposeSheetPitch, type SheetTransposition } from "@/lib/sheet/transpose";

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
const TIE_TIMING_EPSILON = 1e-7;
const STEP_SEMITONES: Record<SheetPitch["step"], number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

function midiForPitch(pitch: SheetPitch): number {
  // In the sheet model C4 is octave 4, and MIDI C4 is 60.
  return 12 + pitch.octave * 12 + STEP_SEMITONES[pitch.step] + pitch.alter;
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

type EventCue = { event: SheetEvent; start: number; end: number };
type PlaybackNote = { start: number; end: number; frequency: number };
type PlaybackVoice = { oscillator: OscillatorNode; gain: GainNode };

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

function playbackFrequency(pitch: SheetPitch, transposition?: SheetTransposition): number {
  return frequencyForPitch(transposition ? transposeSheetPitch(pitch, transposition) : pitch);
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
  const notes = sounded.flatMap(({ event, start, end }) =>
    event.pitches.map((pitch) => ({ start, end, frequency: playbackFrequency(pitch, transposition) })));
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

function scoreNotes(cues: readonly EventCue[], transposition?: SheetTransposition): PlaybackNote[] {
  const notes: PlaybackNote[] = [];
  const openTies = new Map<string, PlaybackNote>();
  for (const { event, start, end } of cues) {
    for (const pitch of event.pitches) {
      const note = { start, end, frequency: playbackFrequency(pitch, transposition) };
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
): {
  stop(): void;
  getActiveEventIds(): string[];
  isFinished(): boolean;
  getMeasureIndex(): number;
  getError(): Error | null;
} {
  const secondsPerBeat = 60 / boundedBpm(bpm);
  const measureDisplayStarts: number[] = [];
  const cues: EventCue[] = [];
  let scoreBeats = 0;
  for (const measure of measures) {
    const measureStart = scoreBeats * secondsPerBeat;
    let displayStart = measureStart;
    const eventEnd = measure.events.reduce((end, event) => Math.max(end, event.onset + event.duration), 0);
    const measureBeats = measure.playbackBeats ?? 0;
    scoreBeats += Math.max(eventEnd, Number.isFinite(measureBeats) ? measureBeats : 0);
    for (const cue of timedEvents(measure.events, measureStart, secondsPerBeat)) {
      if (!cue.event.pitches.length) continue;
      cues.push(cue);
      displayStart = Math.min(displayStart, cue.start);
    }
    // A leading grace cue sounds before its bar's principal notes.
    measureDisplayStarts.push(Math.max(measureDisplayStarts.at(-1) ?? -Infinity, displayStart));
  }
  cues.sort((a, b) => a.start - b.start);
  const notes = scoreNotes(cues, transposition);
  const peak = peakPolyphony(notes);
  if (peak > MAX_OSCILLATORS) {
    throw new RangeError("Bản nhạc có quá nhiều nốt ngân đồng thời. Hãy chọn một khuông hoặc bè.");
  }

  const volume = Math.min(0.16, 0.75 / peak);
  const startTime = context.currentTime + (measures.length ? SCHEDULE_AHEAD_SECONDS : 0);
  const finishTime = startTime + scoreBeats * secondsPerBeat;
  const voices = new Set<PlaybackVoice>();
  const activeCues = new Set<EventCue>();
  let nextNote = 0;
  let nextCue = 0;
  let stopped = false;
  let error: Error | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    stopVoices(voices);
    activeCues.clear();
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

  try {
    schedule();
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
      return Array.from(activeCues, ({ event }) => event.id);
    },
    isFinished() {
      return stopped || context.currentTime >= finishTime;
    },
    getMeasureIndex() {
      if (!measureDisplayStarts.length) return -1;
      const now = context.currentTime;
      let low = 0;
      let high = measureDisplayStarts.length;
      while (low < high) {
        const middle = low + Math.floor((high - low) / 2);
        if (now < startTime + measureDisplayStarts[middle]) high = middle;
        else low = middle + 1;
      }
      return Math.max(0, low - 1);
    },
    getError() {
      return error;
    },
  };
}
