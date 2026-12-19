import { CHROMATIC_SCALE } from "@/constants/musical-keys";
import { parseTokens, readKeyDirective, readNote, type Token } from "@/lib/transpose";
import type { KeyMode } from "@/lib/key-spelling";

export interface KeyCandidate {
  tonic: string;
  mode: KeyMode;
  score: number;
}

export type KeyDetectionSource = "metadata" | "chords" | "notes" | "insufficient";

export interface KeyDetection {
  candidates: KeyCandidate[];
  autoTonic: string | null;
  mode: KeyMode | null;
  source: KeyDetectionSource;
}

const TONICS = CHROMATIC_SCALE;
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
const RELATIVE_LOOP = [0, 7, 9, 5];

type EventKind = "bare" | "neutral" | "major" | "minor" | "dim";

interface NoteEvent {
  pitchClass: number;
  kind: EventKind;
  hasBass: boolean;
}

interface ScoredCandidate extends KeyCandidate {
  pitchClass: number;
}

const TRIAD_KINDS: Record<KeyMode, EventKind[]> = {
  major: ["major", "minor", "minor", "major", "major", "minor", "dim"],
  minor: ["minor", "dim", "major", "minor", "minor", "major", "major"],
};

function qualityKind(quality: string): EventKind {
  const raw = quality.trim();
  const value = raw.toLowerCase();
  if (!value) return "bare";
  if (value.includes("dim") || value.includes("°") || value.includes("ø")) return "dim";
  // A capital M is commonly used for an explicit major chord (M7, M9, ...),
  // while a lower-case m denotes minor. Extensions without a mode (sus/aug)
  // are kept as weak, neutral evidence.
  if (/^M(?!in)/.test(raw)) return "major";
  if (/^(?:sus|aug|add)/.test(value) || value.includes("sus") || value.includes("aug")) return "neutral";
  if (/^(?:m|min)(?!aj)/.test(value)) return "minor";
  return "major";
}

function scaleFor(mode: KeyMode): number[] {
  return mode === "major" ? MAJOR_SCALE : MINOR_SCALE;
}

function parseEvents(text: string, parsed?: readonly Token[]): NoteEvent[] {
  // Remove every ChordPro directive before token parsing. A non-key tag such
  // as {title: C} is metadata, not a musical event and must not bias detection.
  const withoutMetadata = text.replace(/\{[^}\r\n]*\}/g, " ");
  const notes: NonNullable<ReturnType<typeof readNote>>[] = [];
  const tokens = withoutMetadata === text && parsed ? parsed : parseTokens(withoutMetadata);
  for (const token of tokens) {
    if (token.type !== "note") continue;
    const note = readNote(token.value);
    if (note) notes.push(note);
  }

  // Treat runs such as C4 D4 E4 as notes even when they are too short to infer
  // a key. Leave ordinary chord extensions (e.g. C5 G5 or A7 D7) untouched.
  const octaveMelody = notes.length >= 2 &&
    notes.every(({ hasBass, quality }) => !hasBass && /^[0-8]$/.test(quality)) &&
    notes.some(({ quality }) => /^[0-4]$/.test(quality));
  return notes.map(({ pitchClass, solfege, quality, hasBass }) => ({
    pitchClass,
    kind: qualityKind(octaveMelody || (solfege && /^\d+$/.test(quality)) ? "" : quality),
    hasBass,
  }));
}

function relativePair(a: ScoredCandidate, b: ScoredCandidate): boolean {
  if (a.mode === b.mode) return false;
  const major = a.mode === "major" ? a : b;
  const minor = a.mode === "minor" ? a : b;
  return major.pitchClass === (minor.pitchClass + 3) % 12;
}

type ProfileEvent = NoteEvent & { count: number };

function scoreCandidate(
  profile: Iterable<ProfileEvent>,
  events: NoteEvent[],
  tonic: number,
  mode: KeyMode,
  assumeBareChords: boolean,
): number {
  const scale = scaleFor(mode);
  let score = 0;

  for (const event of profile) {
    // Once an explicitly qualified chord is present, a bare root in the same
    // chord stream follows the conventional major-chord spelling (E, A, C),
    // unlike a note-only melody where it must remain mode-neutral.
    const kind: EventKind = event.kind === "bare" && assumeBareChords ? "major" : event.kind;
    const relative = (event.pitchClass - tonic + 12) % 12;
    let degree = scale.indexOf(relative);
    const harmonicMinorLeadingTone = mode === "minor" && relative === 11;
    if (degree < 0 && harmonicMinorLeadingTone) degree = 6;

    if (degree < 0) {
      score -= (kind === "bare" ? 1.25 : 1.5) * event.count;
      continue;
    }

    score += (kind === "bare" || kind === "neutral" ? 1.75 : 2) * event.count;
    if (kind !== "bare" && kind !== "neutral") {
      const expected = TRIAD_KINDS[mode][degree];
      // A major/dominant V is normal in minor tonalities (harmonic minor).
      const dominantInMinor = mode === "minor" && degree === 4 && kind === "major";
      if (dominantInMinor || kind === expected) score += 2.5 * event.count;
      else if (kind === "dim" && expected === "minor") score += 0.75 * event.count;
      else score -= event.count;
    }
  }

  if (events[0]?.pitchClass === tonic) score += 3;
  if (events.at(-1)?.pitchClass === tonic) score += 5;

  if (events.length >= 2) {
    const penultimate = events.at(-2)!;
    const last = events.at(-1)!;
    if (penultimate.pitchClass === (tonic + 7) % 12 && last.pitchClass === tonic) {
      score += 6;
      const penultimateKind = penultimate.kind === "bare" && assumeBareChords ? "major" : penultimate.kind;
      const lastKind = last.kind === "bare" && assumeBareChords ? "major" : last.kind;
      if (penultimateKind === "major") score += 1.5;
      if (mode === "minor" && lastKind === "minor") score += 1;
    }
  }
  return score;
}

/** Detect I–V–vi–IV in any rotation, including a repeated or cropped loop. */
function relativeLoopTonic(events: NoteEvent[]): number | null {
  const distinct = events.filter((event, index) => {
    const previous = events[index - 1];
    return !previous || event.pitchClass !== previous.pitchClass || event.kind !== previous.kind;
  });
  if (distinct.length < RELATIVE_LOOP.length) return null;

  for (let first = 0; first < RELATIVE_LOOP.length; first++) {
    const tonic = (distinct[0].pitchClass - RELATIVE_LOOP[first] + 12) % 12;
    if (distinct.every(({ pitchClass, kind }, index) => {
      const degree = RELATIVE_LOOP[(first + index) % RELATIVE_LOOP.length];
      return pitchClass === (tonic + degree) % 12 &&
        (degree === 9 ? kind === "minor" : kind !== "minor" && kind !== "dim");
    })) return tonic;
  }
  return null;
}

function metadataDetection(text: string): KeyDetection | null {
  const values: Array<{ tonic: string; mode: KeyMode }> = [];
  for (const line of text.split(/\r?\n/)) {
    const parsed = readKeyDirective(line);
    if (!parsed) continue;
    const value = { tonic: TONICS[parsed.pitchClass], mode: parsed.mode };
    if (!values.some((existing) => existing.tonic === value.tonic && existing.mode === value.mode)) values.push(value);
  }
  if (!values.length) return null;

  const candidates = values.map((value) => ({ tonic: value.tonic, mode: value.mode, score: 100 }));
  const sameTonic = values.every(({ tonic }) => tonic === values[0].tonic);
  return {
    candidates,
    autoTonic: sameTonic ? values[0].tonic : null,
    mode: values.length === 1 ? values[0].mode : null,
    source: "metadata",
  };
}

export function detectKey(text: string, parsed?: readonly Token[]): KeyDetection {
  return metadataDetection(text) ?? detectKeyFromEvents(parseEvents(text, parsed));
}

/** Detect the key of a plain note sequence, such as the pitches of a sheet. */
export function detectKeyFromPitchClasses(pitchClasses: readonly number[]): KeyDetection {
  return detectKeyFromEvents(pitchClasses.map((pitchClass) => ({ pitchClass, kind: "bare", hasBass: false })));
}

function detectKeyFromEvents(events: NoteEvent[]): KeyDetection {
  const qualityEvents = events.filter((event) => event.kind !== "bare");
  const source: KeyDetectionSource = qualityEvents.length >= 1 ? "chords" : events.filter((event) => !event.hasBass).length >= 3 ? "notes" : "insufficient";
  if (source === "insufficient") return { candidates: [], autoTonic: null, mode: null, source };

  const assumeBareChords = source === "chords";
  const profile = new Map<string, ProfileEvent>();
  for (const event of events) {
    const key = `${event.pitchClass}:${event.kind}`;
    const existing = profile.get(key);
    if (existing) existing.count++;
    else profile.set(key, { ...event, count: 1 });
  }
  const loopTonic = assumeBareChords ? relativeLoopTonic(events) : null;
  if (loopTonic !== null) {
    const minorTonic = (loopTonic + 9) % 12;
    const candidates: KeyCandidate[] = [
      { tonic: TONICS[loopTonic], mode: "major", score: scoreCandidate(profile.values(), events, loopTonic, "major", true) },
      { tonic: TONICS[minorTonic], mode: "minor", score: scoreCandidate(profile.values(), events, minorTonic, "minor", true) },
    ];
    return {
      candidates: candidates.sort((a, b) => b.score - a.score),
      autoTonic: null,
      mode: null,
      source,
    };
  }

  const scored: ScoredCandidate[] = [];
  for (let pitchClass = 0; pitchClass < 12; pitchClass += 1) {
    for (const mode of ["major", "minor"] as const) {
      scored.push({
        tonic: TONICS[pitchClass],
        mode,
        pitchClass,
        score: scoreCandidate(profile.values(), events, pitchClass, mode, assumeBareChords),
      });
    }
  }
  scored.sort((a, b) => {
    const byScore = b.score - a.score;
    if (byScore) return byScore;
    if (a.mode !== b.mode) return a.mode === "major" ? -1 : 1;
    return a.pitchClass - b.pitchClass;
  });

  const candidates = scored.slice(0, 6).map(({ tonic, mode, score }) => ({ tonic, mode, score }));
  const top = scored[0];
  const second = scored[1];
  const sameTonic = scored.find((candidate) => candidate.pitchClass === top.pitchClass && candidate.mode !== top.mode);
  const margin = top.score - second.score;
  const bestOtherTonic = scored.find((candidate) => candidate.pitchClass !== top.pitchClass);
  const otherTonicMargin = bestOtherTonic ? top.score - bestOtherTonic.score : margin;
  const tonicAnchored = events[0]?.pitchClass === top.pitchClass || events.at(-1)?.pitchClass === top.pitchClass;
  const pitches = new Set(events.filter((event) => assumeBareChords || !event.hasBass).map((event) => event.pitchClass));
  // Sparse melodies and isolated chord pairs may fit several keys.
  const enoughEvidence = pitches.size >= (assumeBareChords ? 3 : 6);

  let autoTonic: string | null = null;
  let mode: KeyMode | null = null;
  if (enoughEvidence && tonicAnchored) {
    const relativeAmbiguity = relativePair(top, second) && margin < 3.5;
    if (margin >= 2.5 && otherTonicMargin >= 2.5 && !relativeAmbiguity) {
      autoTonic = top.tonic;
      mode = top.mode;
    } else if (sameTonic && top.score >= 12 && top.score - sameTonic.score < 2.5 && otherTonicMargin >= 2.5) {
      // The tonic is supported, but there is not enough evidence to call major/minor.
      autoTonic = top.tonic;
      mode = null;
    }
  }

  return { candidates, autoTonic, mode, source };
}
