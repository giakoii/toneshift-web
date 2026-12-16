import { CHROMATIC_SCALE, WESTERN_TO_VIET } from "@/constants/musical-keys";
import { detectKey } from "@/lib/detect-key";
import { getKeySpelling, type KeyMode } from "@/lib/key-spelling";
import type { Token } from "@/lib/transpose";
import type { SheetEvent, SheetKey, SheetPart, SheetPitch, SheetStep } from "@/lib/sheet/types";

const STEPS = ["C", "D", "E", "F", "G", "A", "B"] as const;
const STEP_VALUES: Record<SheetStep, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const SIGNATURE_TONICS: Record<KeyMode, readonly string[]> = {
  major: ["Cb", "Gb", "Db", "Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#"],
  minor: ["Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#", "G#", "D#", "A#"],
};

export type SheetNotation = "western" | "solfege";
export type SheetTransposition = {
  from: string;
  to: string;
  mode: KeyMode | null;
  direction: "up" | "down";
};

export type SheetKeyHint = {
  tonic: string | null;
  mode: KeyMode | null;
  source: "signature" | "detected" | "suggestion" | null;
  suggestions: { tonic: string; mode: KeyMode }[];
};

type SheetFilter = { staff?: string; voice?: string };

function wrap(value: number, size: number): number {
  return ((value % size) + size) % size;
}

function accidentals(alter: number): string {
  return alter >= 0 ? "#".repeat(alter) : "b".repeat(-alter);
}

function tonicIndex(tonic: string): number {
  const spelling = /^([A-G])([#b]{0,2})$/.exec(tonic);
  if (!spelling) throw new Error("Tone không hợp lệ.");
  const alteration = spelling[2].split("").reduce((sum, char) => sum + (char === "#" ? 1 : -1), 0);
  return wrap(STEP_VALUES[spelling[1] as SheetStep] + alteration, 12);
}

function stepOf(spelling: string): SheetStep {
  return spelling[0] as SheetStep;
}

export function formatSheetPitch(pitch: SheetPitch, notation: SheetNotation): string {
  const name = notation === "solfege" ? WESTERN_TO_VIET[pitch.step] : pitch.step;
  return `${name}${accidentals(pitch.alter)}${pitch.octave}`;
}

function spellPitch(absolute: number, spelling: string): SheetPitch {
  const step = stepOf(spelling);
  const alter = spelling.length - 1;
  const signedAlter = spelling[1] === "b" ? -alter : alter;
  return { step, alter: signedAlter, octave: (absolute - STEP_VALUES[step] - signedAlter) / 12 };
}

function makeTransposer(options: SheetTransposition): (pitch: SheetPitch) => SheetPitch {
  const from = tonicIndex(options.from);
  const to = tonicIndex(options.to);
  const upShift = wrap(to - from, 12);
  if (options.from === options.to) return (pitch) => pitch;

  const shift = options.direction === "down" && upShift > 0 ? upShift - 12 : upShift;
  const sourceName = options.from;
  const targetKey = options.mode ? getKeySpelling(options.to, options.mode, true) : null;
  const targetName = targetKey?.tonic ?? options.to;
  const diatonicShift = STEPS.indexOf(stepOf(targetName)) - STEPS.indexOf(stepOf(sourceName));

  return (pitch) => {
    const absolute = pitch.octave * 12 + STEP_VALUES[pitch.step] + pitch.alter + shift;
    const pitchClass = wrap(absolute, 12);
    const step = STEPS[wrap(STEPS.indexOf(pitch.step) + diatonicShift, STEPS.length)];
    const alteration = wrap(pitchClass - STEP_VALUES[step] + 6, 12) - 6;
    if (Math.abs(alteration) <= Math.max(2, Math.abs(pitch.alter))) {
      return spellPitch(absolute, step + accidentals(alteration));
    }

    const scaleSpelling = targetKey?.notes.get(pitchClass);
    if (scaleSpelling) return spellPitch(absolute, scaleSpelling);
    const names = (targetKey?.prefersFlats ?? targetName.includes("b")) ? FLATS : CHROMATIC_SCALE;
    return spellPitch(absolute, names[pitchClass]);
  };
}

export function transposeSheetPitch(pitch: SheetPitch, options: SheetTransposition): SheetPitch {
  return makeTransposer(options)(pitch);
}

export function formatSheetEvents(
  events: readonly SheetEvent[],
  notation: SheetNotation,
  options?: SheetTransposition,
): string {
  const transpose = options ? makeTransposer(options) : (pitch: SheetPitch) => pitch;
  // Different voices can express the same beat through different divisions.
  const ordered = events
    .map((event) => ({ event, onset: Math.round(event.onset * 1e8), grace: event.duration === 0 }))
    .sort((a, b) => a.onset - b.onset || Number(b.grace) - Number(a.grace));
  const groups: { onset: number; grace: boolean; pitches: string[] }[] = [];
  for (const { event, onset, grace } of ordered) {
    const pitches = event.pitches.map((pitch) => formatSheetPitch(transpose(pitch), notation));
    const previous = groups.at(-1);
    if (!grace && previous && !previous.grace && onset === previous.onset) {
      previous.pitches.push(...pitches);
    } else {
      groups.push({ onset, grace, pitches });
    }
  }

  return groups.map((group) => {
    const pitches = [...new Set(group.pitches)];
    if (pitches.length === 0) return "—";
    return pitches.length === 1 ? pitches[0] : `[${pitches.join(" ")}]`;
  }).join(" ");
}

function keyForSignature(signature: SheetKey, mode: KeyMode): string {
  return SIGNATURE_TONICS[mode][signature.fifths + 7]
    ?? CHROMATIC_SCALE[wrap(signature.fifths * 7 - (mode === "minor" ? 3 : 0), 12)];
}

export function detectSheetKey(part: SheetPart, filter: SheetFilter = {}): SheetKeyHint {
  const signature = part.measures[0]?.key;
  if (signature?.mode) {
    return {
      tonic: keyForSignature(signature, signature.mode),
      mode: signature.mode,
      source: "signature",
      suggestions: [],
    };
  }

  const notes: Token[] = [];
  for (const measure of part.measures) {
    const ordered = [...measure.events].sort((a, b) => a.onset - b.onset);
    for (const event of ordered) {
      if ((filter.staff && event.staff !== filter.staff) || (filter.voice && event.voice !== filter.voice)) continue;
      for (const pitch of event.pitches) {
        const pitchClass = wrap(STEP_VALUES[pitch.step] + pitch.alter, 12);
        notes.push({ type: "note", value: CHROMATIC_SCALE[pitchClass] });
      }
    }
  }

  const detected = detectKey("", notes);
  const suggestions = signature
    ? (["major", "minor"] as const).map((mode) => ({ mode, tonic: keyForSignature(signature, mode) }))
    : detected.candidates.slice(0, 2).map(({ tonic, mode }) => ({ tonic, mode }));
  if (detected.autoTonic && detected.mode) {
    const detectedPitch = tonicIndex(detected.autoTonic);
    const compatible = suggestions.find(({ tonic, mode }) => tonicIndex(tonic) === detectedPitch && mode === detected.mode);
    if (!signature || compatible) {
      return { tonic: compatible?.tonic ?? detected.autoTonic, mode: detected.mode, source: "detected", suggestions: [] };
    }
  }
  return {
    tonic: null,
    mode: null,
    source: suggestions.length ? "suggestion" : null,
    suggestions,
  };
}
