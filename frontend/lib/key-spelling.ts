import { CHROMATIC_SCALE, FLAT_ALIASES, KEY_DISPLAY_NAMES, WESTERN_TO_VIET } from "@/constants/musical-keys";

/**
 * Key-aware note spelling used by transposition and key suggestions.
 *
 * The map is keyed by pitch class (C = 0) because a transposed melody can
 * contain chromatic notes as well as notes from the key. The value keeps the
 * diatonic letter and the accidentals that belong to that key.
 */

export type KeyMode = "major" | "minor";

export type KeySpelling = {
  tonic: string;
  notes: ReadonlyMap<number, string>;
  /** Whether the natural scale is more naturally written with flats. */
  prefersFlats: boolean;
};

const NATURAL_PITCHES: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const;

// Prefer the key names a musician would normally write. In particular, the
// sharp-root input values D#, G# and A# become Eb, Ab and Bb where that is the
// conventional key signature. Sharp minor keys such as C#m and G#m remain
// sharp so their raised seventh is correctly written as B# and F##.
const CONVENTIONAL_TONICS: Record<KeyMode, readonly string[]> = {
  major: ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"],
  minor: ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"],
};

const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11] as const;
const MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 10] as const;

function normalizeTonic(tonic: string): number {
  const normalized = tonic
    .trim()
    .replace(/♯/g, "#")
    .replace(/♭/g, "b");
  const name = normalized.charAt(0).toUpperCase() + normalized.slice(1).toLowerCase();
  const pitchClass = CHROMATIC_SCALE.indexOf(FLAT_ALIASES[name] ?? name);
  if (pitchClass >= 0) {
    return pitchClass;
  }

  throw new Error(`Unsupported tonic: ${tonic}`);
}

function normalizePitchClass(pitchClass: number): number {
  return ((pitchClass % 12) + 12) % 12;
}

function accidentalForDifference(difference: number): string {
  if (difference === 0) return "";
  if (difference > 0) return "#".repeat(difference);
  return "b".repeat(-difference);
}

function spellNote(letter: string, pitchClass: number): string {
  const naturalPitch = NATURAL_PITCHES[letter];
  const targetPitch = normalizePitchClass(pitchClass);
  let difference = targetPitch - naturalPitch;

  // Pick the shortest signed accidental. A difference of 11 is a flat, not
  // eleven sharps, and similarly for the other side of the octave.
  if (difference > 6) difference -= 12;
  if (difference < -6) difference += 12;

  return `${letter}${accidentalForDifference(difference)}`;
}

function tonicLetter(tonic: string): (typeof LETTERS)[number] {
  return tonic.charAt(0).toUpperCase() as (typeof LETTERS)[number];
}

function prefersFlats(notes: ReadonlyMap<number, string>): boolean {
  let flats = 0;
  let sharps = 0;

  for (const note of notes.values()) {
    flats += (note.match(/b/g) ?? []).length;
    sharps += (note.match(/#/g) ?? []).length;
  }

  return flats > sharps;
}

function vietnameseTonic(tonic: string): string {
  const root = tonic.charAt(0).toUpperCase();
  return `${WESTERN_TO_VIET[root] ?? root}${tonic.slice(1).replace(/b/g, "♭").replace(/#/g, "♯")}`;
}

/**
 * Format a key for the reader/status UI. Without a mode, preserve the app's
 * existing neutral dropdown labels; with a mode, show the conventional key
 * and its Vietnamese major/minor name.
 */
export function formatKeyLabel(tonic: string, mode: KeyMode | null): string {
  const pitchClass = normalizeTonic(tonic);
  if (mode === null) {
    return KEY_DISPLAY_NAMES[pitchClass];
  }

  const name = CONVENTIONAL_TONICS[mode][pitchClass];
  const modeName = mode === "major" ? "trưởng" : "thứ";
  return `${name} (${vietnameseTonic(name)} ${modeName})`;
}

/**
 * Return the conventional tonic name and scale-aware note spellings for a
 * key. Minor keys include raised sixth and seventh spellings when those pitch
 * classes are not already occupied by a natural-minor degree.
 */
export function getKeySpelling(tonic: string, mode: KeyMode, preserveTonicSpelling = false): KeySpelling {
  const tonicPitch = normalizeTonic(tonic);
  const tonicName = preserveTonicSpelling
    ? tonic.trim().replace(/♯/g, "#").replace(/♭/g, "b")
    : CONVENTIONAL_TONICS[mode][tonicPitch];
  const spelledTonic = tonicName.charAt(0).toUpperCase() + tonicName.slice(1).toLowerCase();
  const intervals = mode === "major" ? MAJOR_INTERVALS : MINOR_INTERVALS;
  const tonicLetterIndex = LETTERS.indexOf(tonicLetter(spelledTonic));
  const notes = new Map<number, string>();

  intervals.forEach((interval, degree) => {
    const letter = LETTERS[(tonicLetterIndex + degree) % LETTERS.length];
    const pitchClass = normalizePitchClass(tonicPitch + interval);
    notes.set(pitchClass, spellNote(letter, pitchClass));
  });
  const usesFlats = prefersFlats(notes);

  if (mode === "minor") {
    // Harmonic/melodic minor commonly raises scale degrees 6 and 7. Keep the
    // natural-minor spelling when an altered pitch class collides with an
    // existing degree; a pitch-class map cannot represent both spellings.
    ([
      { degree: 5, interval: 9 },
      { degree: 6, interval: 11 },
    ] as const).forEach(({ degree, interval }) => {
      const pitchClass = normalizePitchClass(tonicPitch + interval);
      if (notes.has(pitchClass)) return;

      const letter = LETTERS[(tonicLetterIndex + degree) % LETTERS.length];
      notes.set(pitchClass, spellNote(letter, pitchClass));
    });
  }

  return {
    tonic: spelledTonic,
    notes,
    prefersFlats: usesFlats,
  };
}
