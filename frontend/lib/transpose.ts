import { CHROMATIC_SCALE, FLAT_ALIASES } from "@/constants/musical-keys";

export interface Token {
  type: "note" | "text" | "separator";
  value: string;
}

interface Span {
  start: number;
  end: number;
}

type VietStyle = "full" | "plain" | "dstroke";

// Case-insensitive character classes for the Vietnamese names, so "la", "La" and "LA" all match.
// Western roots stay uppercase-only: lowercase single letters are far too common in lyrics.
const ci = (word: string) =>
  [...word]
    .map((c) => {
      const up = c.toUpperCase();
      const low = c.toLowerCase();
      return up === low ? c : `[${up}${low}]`;
    })
    .join("");

const VIET_ROOT = ["Sol", "Đô", "Đo", "Dô", "Do", "Rê", "Re", "Mi", "Fa", "La", "Si"].map(ci).join("|");
const ROOT = `(?:${VIET_ROOT}|[A-G])`;
const ACCIDENTAL = "[#b♯♭]";
const QUALITY = "(?:maj|min|dim|aug|sus|add|m|M|\\d+|[#b♯♭+°ø]|\\([^()\\s]*\\))*";
const CHORD_RE = new RegExp(`^(${ROOT})(${ACCIDENTAL}?)(${QUALITY})(?:/(${ROOT})(${ACCIDENTAL}?))?$`, "u");

// A lowercase solfege name with no marks ("la", "mi", "sib") is also an ordinary Vietnamese word,
// so it only counts as a chord on a line that is clearly a chord line.
const WEAK_RE = /^(?:do|re|mi|fa|sol|la|si)[#b♯♭]?$/;

const WORD_RE = /[^\s,;|\-–—]+/g;
const LEADING_PUNCT = /^[[({<"'*~]+/;
const TRAILING_PUNCT = /[\])}>.,;:!?"'*~]+$/;
const IGNORABLE_WORD = /^(?:[.:!?"'*~=+<>…•·()[\]{}\\/]+|[([{]?[x×]?\d+[x×]?[)\]}]?[.:]?)$/i;
const SECTION_LABEL = /^(?:intro|outro|verse|chorus|bridge|solo|coda|interlude|pre-?chorus|capo|đk|dk)$/i;

const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const FLAT_TARGET_KEYS = new Set(["F", "A#", "D#", "G#", "C#"]);

const WESTERN_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const VIET_PC: Record<string, number> = {
  "đô": 0, "đo": 0, "dô": 0, do: 0,
  "rê": 2, re: 2,
  mi: 4, fa: 5, sol: 7, la: 9, si: 11,
};
const VIET_NAME: Record<string, Record<VietStyle, string>> = {
  C: { full: "Đô", plain: "Do", dstroke: "Đo" },
  D: { full: "Rê", plain: "Re", dstroke: "Re" },
  E: { full: "Mi", plain: "Mi", dstroke: "Mi" },
  F: { full: "Fa", plain: "Fa", dstroke: "Fa" },
  G: { full: "Sol", plain: "Sol", dstroke: "Sol" },
  A: { full: "La", plain: "La", dstroke: "La" },
  B: { full: "Si", plain: "Si", dstroke: "Si" },
};

function isChord(text: string): boolean {
  return text.length <= 24 && CHORD_RE.test(text);
}

function rootToPc(root: string): number {
  return /^[A-G]$/.test(root) ? WESTERN_PC[root] : VIET_PC[root.toLowerCase()];
}

function accidentalValue(acc: string): number {
  if (acc === "#" || acc === "♯") return 1;
  if (acc === "b" || acc === "♭") return -1;
  return 0;
}

function ownVietStyle(root: string): VietStyle | null {
  const lower = root.toLowerCase();
  if (lower === "do" || lower === "re") return "plain";
  if (lower === "đo") return "dstroke";
  if (lower === "đô" || lower === "dô" || lower === "rê") return "full";
  return null;
}

/** Plain style when the text writes "Do"/"Re" and never "Đô"/"Rê". */
function detectDocStyle(chords: string[]): VietStyle {
  let plain = false;
  let dstroke = false;
  let full = false;
  for (const chord of chords) {
    const m = CHORD_RE.exec(chord);
    if (!m) continue;
    for (const root of [m[1], m[4]]) {
      if (!root) continue;
      const style = ownVietStyle(root);
      if (style === "plain") plain = true;
      else if (style === "dstroke") dstroke = true;
      else if (style === "full") full = true;
    }
  }
  if (full) return "full";
  if (dstroke) return "dstroke";
  return plain ? "plain" : "full";
}

function applyCase(name: string, original: string): string {
  if (original.length > 1 && original === original.toUpperCase() && original !== original.toLowerCase()) {
    return name.toUpperCase();
  }
  if (original === original.toLowerCase()) return name.toLowerCase();
  return name;
}

function formatRoot(
  root: string,
  acc: string,
  semitones: number,
  preferFlats: boolean,
  docStyle: VietStyle,
): string {
  const pc = (((rootToPc(root) + accidentalValue(acc) + semitones) % 12) + 12) % 12;
  const unicode = acc === "♯" || acc === "♭";
  const note = (preferFlats ? FLAT_NAMES : SHARP_NAMES)[pc];
  const letter = note[0];
  let accOut = note.length > 1 ? note[1] : "";
  if (unicode && accOut) accOut = accOut === "#" ? "♯" : "♭";

  if (/^[A-G]$/.test(root)) return letter + accOut;

  const style = ownVietStyle(root) ?? docStyle;
  return applyCase(VIET_NAME[letter][style], root) + accOut;
}

function transposeChord(chord: string, semitones: number, preferFlats: boolean, docStyle: VietStyle): string {
  const m = CHORD_RE.exec(chord);
  if (!m) return chord;
  const [, root, acc, quality, bass, bassAcc] = m;
  let out = formatRoot(root, acc, semitones, preferFlats, docStyle) + quality;
  if (bass) out += "/" + formatRoot(bass, bassAcc ?? "", semitones, preferFlats, docStyle);
  return out;
}

function getSemitones(fromKey: string, toKey: string): number {
  const from = CHROMATIC_SCALE.indexOf(FLAT_ALIASES[fromKey] ?? fromKey);
  const to = CHROMATIC_SCALE.indexOf(FLAT_ALIASES[toKey] ?? toKey);
  if (from === -1 || to === -1) return 0;
  return (to - from + 12) % 12;
}

/** Split a glued word such as "Đôla" or "LaĐô3" into consecutive chords. */
function splitGlued(core: string, base: number): Span[] | null {
  if (core.length > 24) return null;
  const walk = (from: number): Span[] | null => {
    if (from === core.length) return [];
    for (let end = core.length; end > from; end--) {
      if (isChord(core.slice(from, end))) {
        const rest = walk(end);
        if (rest) return [{ start: base + from, end: base + end }, ...rest];
      }
    }
    return null;
  };
  const spans = walk(0);
  return spans && spans.length >= 2 ? spans : null;
}

/** Resolve one whitespace-delimited word to chord spans, or null when it is not made of chords. */
function resolveWord(word: string, base: number): Span[] | null {
  const lead = (word.match(LEADING_PUNCT)?.[0] ?? "").length;
  const trail = (word.match(TRAILING_PUNCT)?.[0] ?? "").length;

  for (let l = lead; l >= 0; l--) {
    for (let t = trail; t >= 0; t--) {
      const core = word.slice(l, word.length - t);
      if (core && isChord(core)) return [{ start: base + l, end: base + word.length - t }];
    }
  }

  const core = word.slice(lead, word.length - trail);
  return core ? splitGlued(core, base + lead) : null;
}

function isNeutralWord(word: string): boolean {
  if (IGNORABLE_WORD.test(word) || word.endsWith(":")) return true;
  const bare = word.replace(LEADING_PUNCT, "").replace(TRAILING_PUNCT, "");
  return SECTION_LABEL.test(bare);
}

/**
 * Find chord spans in one line.
 * - Chord line (most words are chords): every chord in it counts, in any case / without diacritics.
 * - Lyric line: only explicit [Am]-style chords count, so words like "Em", "la", "mi" stay untouched.
 */
function scanLine(line: string): Span[] {
  const spans: Span[] = [];
  let chordWords = 0;
  let otherWords = 0;
  let hasStrong = false;
  const weakPitches = new Set<number>();

  for (const m of line.matchAll(WORD_RE)) {
    const word = m[0];
    if (isNeutralWord(word)) continue;
    const resolved = resolveWord(word, m.index);
    if (!resolved) {
      otherWords++;
      continue;
    }
    chordWords++;
    for (const span of resolved) {
      spans.push(span);
      const piece = line.slice(span.start, span.end);
      if (WEAK_RE.test(piece)) {
        const cm = CHORD_RE.exec(piece);
        if (cm) weakPitches.add((rootToPc(cm[1]) + accidentalValue(cm[2]) + 12) % 12);
      } else {
        hasStrong = true;
      }
    }
  }

  const isChordLine =
    chordWords > 0 &&
    chordWords / (chordWords + otherWords) > 0.5 &&
    (hasStrong || weakPitches.size >= 3);
  if (isChordLine) return spans;

  const bracketed: Span[] = [];
  for (const m of line.matchAll(/\[([^\]\n]*)\]/g)) {
    const inner = m[1];
    const innerStart = m.index + 1;
    const found: Span[] = [];
    let valid = false;
    for (const w of inner.matchAll(WORD_RE)) {
      if (IGNORABLE_WORD.test(w[0])) continue;
      const resolved = resolveWord(w[0], innerStart + w.index);
      if (!resolved) {
        valid = false;
        found.length = 0;
        break;
      }
      valid = true;
      found.push(...resolved);
    }
    if (valid) bracketed.push(...found);
  }
  return bracketed;
}

function pushTextTokens(tokens: Token[], segment: string) {
  for (const part of segment.split(/([/\-|])/)) {
    if (!part) continue;
    tokens.push({ type: /^[/\-|]$/.test(part) ? "separator" : "text", value: part });
  }
}

function tokenize(text: string, transform?: (chord: string) => string): Token[] {
  const spans: Span[] = [];
  let offset = 0;
  for (const line of text.split("\n")) {
    for (const s of scanLine(line)) spans.push({ start: s.start + offset, end: s.end + offset });
    offset += line.length + 1;
  }

  const tokens: Token[] = [];
  let last = 0;
  for (const span of spans) {
    if (span.start > last) pushTextTokens(tokens, text.slice(last, span.start));
    const chord = text.slice(span.start, span.end);
    tokens.push({ type: "note", value: transform ? transform(chord) : chord });
    last = span.end;
  }
  if (last < text.length) pushTextTokens(tokens, text.slice(last));
  return tokens;
}

function makeTransform(text: string, fromKey: string, toKey: string): ((chord: string) => string) | undefined {
  const semitones = getSemitones(fromKey, toKey);
  if (semitones === 0) return undefined;
  const preferFlats = FLAT_TARGET_KEYS.has(FLAT_ALIASES[toKey] ?? toKey);
  const docStyle = detectDocStyle(tokenize(text).filter((t) => t.type === "note").map((t) => t.value));
  return (chord) => transposeChord(chord, semitones, preferFlats, docStyle);
}

/**
 * Parse text into tokens for syntax highlighting.
 */
export function parseTokens(text: string): Token[] {
  return tokenize(text);
}

/**
 * Transpose all chords in a text from one key to another.
 */
export function transposeText(text: string, fromKey: string, toKey: string): string {
  const transform = makeTransform(text, fromKey, toKey);
  if (!transform) return text;
  return tokenize(text, transform)
    .map((t) => t.value)
    .join("");
}

/**
 * Transpose and parse in one step (convenience for highlighted output).
 */
export function transposeAndParse(text: string, fromKey: string, toKey: string): Token[] {
  return tokenize(text, makeTransform(text, fromKey, toKey));
}
