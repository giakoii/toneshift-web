import type { SheetEvent, SheetPitch } from "@/lib/sheet/types";
import { transposeSheetPitch, type SheetTransposition } from "@/lib/sheet/transpose";

export const MIN_PLAYBACK_BPM = 40;
export const MAX_PLAYBACK_BPM = 220;
export const DEFAULT_PLAYBACK_BPM = 90;

const GRACE_SECONDS = 0.075;
const SCHEDULE_AHEAD_SECONDS = 0.1;
const MAX_OSCILLATORS = 512;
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

/** Schedule the supplied measure once on an already-running AudioContext. */
export function startMeasurePlayback(
  context: AudioContext,
  events: readonly SheetEvent[],
  bpm: number,
  transposition?: SheetTransposition,
): { stop(): void; getActiveEventIds(): string[]; isFinished(): boolean } {
  const secondsPerBeat = 60 / boundedBpm(bpm);
  if (events.reduce((count, event) => count + event.pitches.length, 0) > MAX_OSCILLATORS) {
    throw new RangeError("Ô nhịp có quá nhiều nốt để phát cùng một lượt. Hãy chọn một khuông hoặc bè.");
  }

  const startTime = context.currentTime + SCHEDULE_AHEAD_SECONDS;
  const voices: { oscillator: OscillatorNode; gain: GainNode }[] = [];
  const graceCounts = new Map<string, number>();
  const gracePlayed = new Map<string, number>();
  for (const event of events) {
    if (event.duration === 0 && event.pitches.length) {
      const group = graceGroup(event);
      graceCounts.set(group, (graceCounts.get(group) ?? 0) + 1);
    }
  }
  const cues = events.map((event) => {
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
    return {
      id: event.id,
      start,
      end,
      frequencies: event.pitches.map((pitch) => frequencyForPitch(transposition ? transposeSheetPitch(pitch, transposition) : pitch)),
    };
  });
  const sounded = cues.filter((cue) => cue.frequencies.length > 0);
  const finishTime = cues.reduce((end, cue) => Math.max(end, cue.end), startTime);
  const edges = sounded.flatMap(({ start, end, frequencies }) => [
    { time: start, change: frequencies.length }, { time: end, change: -frequencies.length },
  ]).sort((a, b) => a.time - b.time || a.change - b.change);
  let simultaneous = 0;
  let peak = 1;
  for (const { change } of edges) {
    simultaneous += change;
    peak = Math.max(peak, simultaneous);
  }
  const volume = Math.min(0.16, 0.75 / peak);
  let stopped = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    for (const { oscillator, gain } of voices) {
      try { oscillator.stop(); } catch { /* the oscillator may not have started */ }
      oscillator.disconnect();
      gain.disconnect();
    }
    voices.length = 0;
  };

  try {
    for (const { start, end, frequencies } of sounded) {
      const duration = end - start;
      const attack = Math.min(0.012, duration * 0.2);
      const release = Math.min(0.04, duration * 0.3);
      for (const frequency of frequencies) {
        const gain = context.createGain();
        const oscillator = context.createOscillator();
        voices.push({ oscillator, gain });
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
      return sounded.filter(({ start, end }) => now >= start && now < end).map(({ id }) => id);
    },
    isFinished() {
      return stopped || context.currentTime >= finishTime;
    },
  };
}
