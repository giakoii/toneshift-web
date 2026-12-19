// 12 notes in the Western chromatic scale
export const CHROMATIC_SCALE = [
  "C", "C#", "D", "D#", "E", "F",
  "F#", "G", "G#", "A", "A#", "B"
];

// The same pitch classes spelled with flats
export const FLAT_SCALE = [
  "C", "Db", "D", "Eb", "E", "F",
  "Gb", "G", "Ab", "A", "Bb", "B"
];

// Pitch class of each natural note letter (C = 0)
export const NATURAL_PITCHES: Readonly<Record<string, number>> = {
  C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11,
};

// Human-readable labels for dropdowns (includes Vietnamese names)
export const KEY_DISPLAY_NAMES = [
  "C (Đô)", "C# / Db", "D (Rê)", "D# / Eb", "E (Mi)", "F (Fa)",
  "F# / Gb", "G (Sol)", "G# / Ab", "A (La)", "A# / Bb", "B (Si)"
];

// Western → Vietnamese root mapping
export const WESTERN_TO_VIET: Record<string, string> = {
  "C": "Đô", "D": "Rê", "E": "Mi", "F": "Fa",
  "G": "Sol", "A": "La", "B": "Si"
};
