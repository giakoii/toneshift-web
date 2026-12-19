import { CHROMATIC_SCALE, FLAT_SCALE, NATURAL_PITCHES, WESTERN_TO_VIET } from "@/constants/musical-keys";
import { detectKeyFromPitchClasses } from "@/lib/detect-key";
import { accidentalText, getKeySpelling, normalizePitchClass, pitchClassOf, type KeyMode } from "@/lib/key-spelling";
import type { SheetEvent, SheetKey, SheetPart, SheetPitch, SheetStep } from "@/lib/sheet/types";

const STEPS = ["C", "D", "E", "F", "G", "A", "B"] as const;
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

function stepOf(spelling: string): SheetStep {
  return spelling[0] as SheetStep;
}

export function formatSheetPitch(pitch: SheetPitch, notation: SheetNotation): string {
  const name = notation === "solfege" ? WESTERN_TO_VIET[pitch.step] : pitch.step;
  return `${name}${accidentalText(pitch.alter)}${pitch.octave}`;
}

function spellPitch(absolute: number, spelling: string): SheetPitch {
  const step = stepOf(spelling);
  const alter = spelling.length - 1;
  const signedAlter = spelling[1] === "b" ? -alter : alter;
  return { step, alter: signedAlter, octave: (absolute - NATURAL_PITCHES[step] - signedAlter) / 12 };
}

// The transposer works on the spelled tonic letters, so it only takes uppercase ASCII names.
const SHEET_TONIC = /^[A-G](?:#{1,2}|b{1,2})?$/;

function sheetTonicPitch(tonic: string): number {
  if (!SHEET_TONIC.test(tonic)) throw new Error(`Tone không hợp lệ: ${tonic}`);
  return pitchClassOf(tonic);
}

function wrapStep(index: number): number {
  return ((index % STEPS.length) + STEPS.length) % STEPS.length;
}

/** Build a pitch transposer once, then apply it to every note. Without options, pitches are unchanged. */
export function createSheetTransposer(options?: SheetTransposition): (pitch: SheetPitch) => SheetPitch {
  if (!options) return (pitch) => pitch;
  const from = sheetTonicPitch(options.from);
  const to = sheetTonicPitch(options.to);
  const upShift = normalizePitchClass(to - from);
  if (options.from === options.to) return (pitch) => pitch;

  const shift = options.direction === "down" && upShift > 0 ? upShift - 12 : upShift;
  const sourceName = options.from;
  const targetKey = options.mode ? getKeySpelling(options.to, options.mode, true) : null;
  const targetName = targetKey?.tonic ?? options.to;
  const diatonicShift = STEPS.indexOf(stepOf(targetName)) - STEPS.indexOf(stepOf(sourceName));

  return (pitch) => {
    const absolute = pitch.octave * 12 + NATURAL_PITCHES[pitch.step] + pitch.alter + shift;
    const pitchClass = normalizePitchClass(absolute);
    const step = STEPS[wrapStep(STEPS.indexOf(pitch.step) + diatonicShift)];
    const alteration = normalizePitchClass(pitchClass - NATURAL_PITCHES[step] + 6) - 6;
    if (Math.abs(alteration) <= Math.max(2, Math.abs(pitch.alter))) {
      return spellPitch(absolute, step + accidentalText(alteration));
    }

    const scaleSpelling = targetKey?.notes.get(pitchClass);
    if (scaleSpelling) return spellPitch(absolute, scaleSpelling);
    const names = (targetKey?.prefersFlats ?? targetName.includes("b")) ? FLAT_SCALE : CHROMATIC_SCALE;
    return spellPitch(absolute, names[pitchClass]);
  };
}

export function formatSheetEvents(
  events: readonly SheetEvent[],
  notation: SheetNotation,
  options?: SheetTransposition,
): string {
  const transpose = createSheetTransposer(options);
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
    ?? CHROMATIC_SCALE[normalizePitchClass(signature.fifths * 7 - (mode === "minor" ? 3 : 0))];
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

  const pitchClasses: number[] = [];
  for (const measure of part.measures) {
    const ordered = [...measure.events].sort((a, b) => a.onset - b.onset);
    for (const event of ordered) {
      if ((filter.staff && event.staff !== filter.staff) || (filter.voice && event.voice !== filter.voice)) continue;
      for (const pitch of event.pitches) {
        pitchClasses.push(normalizePitchClass(NATURAL_PITCHES[pitch.step] + pitch.alter));
      }
    }
  }

  const detected = detectKeyFromPitchClasses(pitchClasses);
  const suggestions = signature
    ? (["major", "minor"] as const).map((mode) => ({ mode, tonic: keyForSignature(signature, mode) }))
    : detected.candidates.slice(0, 2).map(({ tonic, mode }) => ({ tonic, mode }));
  if (detected.autoTonic && detected.mode) {
    const detectedPitch = pitchClassOf(detected.autoTonic);
    const compatible = suggestions.find(({ tonic, mode }) => pitchClassOf(tonic) === detectedPitch && mode === detected.mode);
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
