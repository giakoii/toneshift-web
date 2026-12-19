import { KEY_DISPLAY_NAMES, NATURAL_PITCHES, WESTERN_TO_VIET } from "@/constants/musical-keys";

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

const NOTE_NAME = /^([A-Ga-g])([#♯]{0,2}|[b♭]{0,2})$/;

/** Wrap any integer into a pitch class from 0 (C) to 11 (B). */
export function normalizePitchClass(pitchClass: number): number {
  return ((pitchClass % 12) + 12) % 12;
}

/**
 * Pitch class of a key or note name such as "C", "f#", "Bb", "E♭" or "F##".
 * Throws for anything else so a wrong key never transposes silently.
 */
export function pitchClassOf(name: string): number {
  const match = NOTE_NAME.exec(name.trim());
  if (!match) throw new Error(`Tone không hợp lệ: ${name}`);
  const [, letter, accidental] = match;
  const direction = /[#♯]/.test(accidental) ? 1 : -1;
  return normalizePitchClass(NATURAL_PITCHES[letter.toUpperCase()] + direction * accidental.length);
}

/** ASCII accidentals for a signed alteration: 2 → "##", -1 → "b", 0 → "". */
export function accidentalText(alteration: number): string {
  return alteration >= 0 ? "#".repeat(alteration) : "b".repeat(-alteration);
}

/** Replace ASCII accidentals with ♯ and ♭ for display. */
export function toUnicodeAccidentals(text: string): string {
  return text.replace(/#/g, "♯").replace(/b/g, "♭");
}

/** Vietnamese display name of a Western note or key name, e.g. "Bb" → "Si♭". */
export function vietnameseNoteName(name: string): string {
  const root = name.charAt(0).toUpperCase();
  return `${WESTERN_TO_VIET[root] ?? root}${toUnicodeAccidentals(name.slice(1))}`;
}

function spellNote(letter: string, pitchClass: number): string {
  const naturalPitch = NATURAL_PITCHES[letter];
  const targetPitch = normalizePitchClass(pitchClass);
  let difference = targetPitch - naturalPitch;

  // Pick the shortest signed accidental. A difference of 11 is a flat, not
  // eleven sharps, and similarly for the other side of the octave.
  if (difference > 6) difference -= 12;
  if (difference < -6) difference += 12;

  return `${letter}${accidentalText(difference)}`;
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

/**
 * Format a key for the reader/status UI. Without a mode, preserve the app's
 * existing neutral dropdown labels; with a mode, show the conventional key
 * and its Vietnamese major/minor name.
 */
export function formatKeyLabel(tonic: string, mode: KeyMode | null): string {
  const pitchClass = pitchClassOf(tonic);
  if (mode === null) {
    return KEY_DISPLAY_NAMES[pitchClass];
  }

  const name = CONVENTIONAL_TONICS[mode][pitchClass];
  const modeName = mode === "major" ? "trưởng" : "thứ";
  return `${name} (${vietnameseNoteName(name)} ${modeName})`;
}

/**
 * Return the conventional tonic name and scale-aware note spellings for a
 * key. Minor keys include raised sixth and seventh spellings when those pitch
 * classes are not already occupied by a natural-minor degree.
 */
export function getKeySpelling(tonic: string, mode: KeyMode, preserveTonicSpelling = false): KeySpelling {
  const tonicPitch = pitchClassOf(tonic);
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
