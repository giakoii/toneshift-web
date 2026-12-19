import { CHROMATIC_SCALE, FLAT_SCALE, NATURAL_PITCHES } from "@/constants/musical-keys";
import { getKeySpelling, normalizePitchClass, pitchClassOf, toUnicodeAccidentals, type KeyMode } from "@/lib/key-spelling";

export interface Token {
  type: "note" | "text";
  value: string;
}

interface Span {
  start: number;
  end: number;
}

type VietStyle = "full" | "plain" | "dstroke";

// Case-insensitive character classes for Vietnamese note names.
const ci = (word: string) =>
  [...word]
    .map((c) => {
      const up = c.toUpperCase();
      const low = c.toLowerCase();
      return up === low ? c : `[${up}${low}]`;
    })
    .join("");

const VIET_ROOT = ["Sol", "Đô", "Đo", "Dô", "Do", "Rê", "Re", "Mi", "Fa", "La", "Si"].map(ci).join("|");
const ROOT = `(?:${VIET_ROOT}|[A-Ga-g])`;
const ACCIDENTAL = "(?:[#♯]{1,2}|[b♭]{1,2})";
// Keep `\d` (not `\d+`): inside the outer `(...)*` a nested `+` makes CHORD_RE backtrack
// exponentially on words like "C1111111111111111111111x". Both match the same language.
const QUALITY = "(?:maj|min|dim|aug|sus|add|m|M|\\d|[#b♯♭+°ø]|\\([^()\\s]*\\))*";
const CHORD_RE = new RegExp(
  `^(${ROOT})(${ACCIDENTAL}?)(${QUALITY})(?:([/⁄∕])(${ROOT})(${ACCIDENTAL}?))?$`,
  "u",
);
const KEY_DIRECTIVE_RE = new RegExp(
  `^(\\s*\\{\\s*(?:key\\s*:\\s*|meta\\s*:\\s*key\\s+))([A-Ga-g]${ACCIDENTAL}?)(?:\\s*(minor|min|m|major|maj))?\\s*\\}\\s*$`,
  "iu",
);
const CHORDPRO_DIRECTIVE_RE = /^\s*\{\s*[a-z_][\w-]*\s*(?::[^}\r\n]*)?\}\s*$/i;

// Plain note names can be lyric syllables in any case, e.g. "La La La".
const PLAIN_SOLFEGE = /^(?:do|re|mi|fa|sol|la|si)b?$/i;
const LOWER_WESTERN_ROOT = /^[a-g]$/;
const LYRIC_EM = /^em$/i;
const AMBIGUOUS_PAREN_WORD = /^(?:[a-g]m?|(?:do|re|mi|fa|sol|la|si)b?)$/;

const WORD_RE = /[^\s,;|\-–—]+/g;
// Parentheses attached to a chord, as in C7(b9), are part of its quality.
const EXPLICIT_CHORDS = /\[([^\]\r\n]*)\]|(?<![\p{L}\p{N}#♯♭])\(((?:[^()[\]\r\n]|\([^()[\]\r\n]*\))*)\)/gu;
const TAB_LINE = /^\s*[A-Ga-g][#b♯♭]?\s*\|(?=[^\r\n]*(?:--|\d))[|\s\dhpsbrtx/\\~().<>^*\-]*$/i;

export function isTablatureLine(line: string): boolean {
  return TAB_LINE.test(line);
}
const LEADING_PUNCT = /^[[({<"'*~]+/;
const TRAILING_PUNCT = /[\])}>.,;:!?"'*~]+$/;
const IGNORABLE_WORD = /^(?:[.:!?"'*~=+<>…•·()[\]{}\\/]+|[([{]?[x×]?\d+[x×]?[)\]}]?[.:]?)$/i;
const SECTION_LABEL = /^(?:intro|outro|verse|chorus|bridge|solo|coda|interlude|pre-?chorus|capo|đk|dk)$/i;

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
  return /^[A-Ga-g]$/.test(root) ? NATURAL_PITCHES[root.toUpperCase()] : VIET_PC[root.toLowerCase()];
}

function accidentalValue(acc: string): number {
  if (acc.startsWith("#") || acc.startsWith("♯")) return acc.length;
  if (acc.startsWith("b") || acc.startsWith("♭")) return -acc.length;
  return 0;
}

export function readNote(symbol: string) {
  const match = CHORD_RE.exec(symbol);
  if (!match) return null;
  const [, root, accidental, quality, , bass] = match;
  return {
    pitchClass: normalizePitchClass(rootToPc(root) + accidentalValue(accidental)),
    quality,
    solfege: !/^[A-Ga-g]$/.test(root),
    hasBass: Boolean(bass),
  };
}

export function readKeyDirective(line: string) {
  const match = KEY_DIRECTIVE_RE.exec(line);
  if (!match) return null;
  const [, prefix, root, suffix] = match;
  const note = readNote(root);
  if (!note) return null;
  const mode: KeyMode = suffix !== "M" && /^m(?:in(?:or)?)?$/i.test(suffix ?? "") ? "minor" : "major";
  return { pitchClass: note.pitchClass, mode, start: prefix.length, end: prefix.length + root.length };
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
    for (const root of [m[1], m[5]]) {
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
  spell: (pitchClass: number) => string,
  docStyle: VietStyle,
): string {
  const pc = normalizePitchClass(rootToPc(root) + accidentalValue(acc) + semitones);
  const note = spell(pc);
  const letter = note[0];
  let accOut = note.slice(1);
  if (/[♯♭]/.test(acc)) accOut = toUnicodeAccidentals(accOut);

  if (/^[A-Ga-g]$/.test(root)) return applyCase(letter, root) + accOut;

  const style = ownVietStyle(root) ?? docStyle;
  return applyCase(VIET_NAME[letter][style], root) + accOut;
}

function transposeChord(
  chord: string,
  semitones: number,
  spell: (pitchClass: number) => string,
  docStyle: VietStyle,
): string {
  const m = CHORD_RE.exec(chord);
  if (!m) return chord;
  const [, root, acc, quality, slash, bass, bassAcc] = m;
  let out = formatRoot(root, acc, semitones, spell, docStyle) + quality;
  if (bass) out += slash + formatRoot(bass, bassAcc ?? "", semitones, spell, docStyle);
  return out;
}

function getSemitones(fromKey: string, toKey: string): number {
  return normalizePitchClass(pitchClassOf(toKey) - pitchClassOf(fromKey));
}

/** Split a glued word such as "Đôla" or "LaĐô3" into consecutive chords. */
function splitGlued(core: string, base: number): Span[] | null {
  if (core.length > 24) return null;
  const failed = new Set<number>();
  const walk = (from: number): Span[] | null => {
    if (from === core.length) return [];
    if (failed.has(from)) return null;
    for (let end = core.length; end > from; end--) {
      const match = CHORD_RE.exec(core.slice(from, end));
      // Do not split ordinary words such as "fade" into lowercase Western roots.
      if (match && !LOWER_WESTERN_ROOT.test(match[1])) {
        const rest = walk(end);
        if (rest) return [{ start: base + from, end: base + end }, ...rest];
      }
    }
    failed.add(from);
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

function scanAnnotation(inner: string, offset: number): Span[] {
  const spans: Span[] = [];
  for (const word of inner.matchAll(WORD_RE)) {
    if (IGNORABLE_WORD.test(word[0])) continue;
    const resolved = resolveWord(word[0], offset + word.index);
    if (!resolved) return [];
    spans.push(...resolved);
  }
  return spans;
}

/** Use explicit chord markers first and require stronger evidence for bare notes in lyrics. */
function scanLine(line: string): Span[] {
  if (isTablatureLine(line)) return [];
  if (CHORDPRO_DIRECTIVE_RE.test(line)) {
    const key = readKeyDirective(line);
    return key ? [{ start: key.start, end: key.end }] : [];
  }

  const explicit: Span[] = [];
  const unmarked: { text: string; offset: number }[] = [];
  let cursor = 0;
  for (const match of line.matchAll(EXPLICIT_CHORDS)) {
    const inner = match[1] ?? match[2];
    // "(am)" can be prose. Square brackets or a chord-only line make the intent clear.
    if (match[2] !== undefined && AMBIGUOUS_PAREN_WORD.test(inner.trim())) continue;
    const spans = scanAnnotation(inner, match.index + 1);
    if (!spans.length) continue;
    unmarked.push({ text: line.slice(cursor, match.index), offset: cursor });
    explicit.push(...spans);
    cursor = match.index + match[0].length;
  }
  unmarked.push({ text: line.slice(cursor), offset: cursor });

  const bare: Span[] = [];
  const strongBare: Span[] = [];
  const weakPitches = new Set<number>();
  let weakWords = 0;
  let strongWords = 0;
  let otherWords = 0;
  for (const { text, offset } of unmarked) {
    for (const match of text.matchAll(WORD_RE)) {
      const word = match[0];
      if (isNeutralWord(word)) continue;
      const resolved = resolveWord(word, offset + match.index);
      if (!resolved) {
        otherWords++;
        continue;
      }
      let strongWord = false;
      for (const span of resolved) {
        bare.push(span);
        const piece = line.slice(span.start, span.end);
        const [, root, acc] = CHORD_RE.exec(piece)!;
        if (PLAIN_SOLFEGE.test(piece) || LOWER_WESTERN_ROOT.test(root)) {
          weakPitches.add(normalizePitchClass(rootToPc(root) + accidentalValue(acc)));
        } else {
          strongWord = true;
          if (!LYRIC_EM.test(piece)) strongBare.push(span);
        }
      }
      if (strongWord) strongWords++;
      else weakWords++;
    }
  }

  let inferred: Span[] = [];
  if (otherWords === 0) {
    // A word beside only explicit chord markers still may be a lyric, e.g. "[C] Em".
    const emOnly = !explicit.length && !weakWords && strongWords > 0;
    if (strongBare.length || weakPitches.size >= 3 || emOnly) inferred = bare;
  } else if (strongWords > otherWords + weakWords) {
    inferred = strongBare;
  }
  return [...explicit, ...inferred].sort((a, b) => a.start - b.start);
}

function pushTextTokens(tokens: Token[], segment: string) {
  if (segment) tokens.push({ type: "text", value: segment });
}

function transposeTokens(tokens: Token[], semitones: number, toKey: string, mode: KeyMode | null): Token[] {
  const target = mode ? getKeySpelling(toKey, mode) : null;
  const preferFlats = (target ?? getKeySpelling(toKey, "major")).prefersFlats;
  const fallback = preferFlats ? FLAT_SCALE : CHROMATIC_SCALE;
  const spell = (pc: number) => target?.notes.get(pc) ?? fallback[pc];
  const docStyle = detectDocStyle(tokens.filter((token) => token.type === "note").map((token) => token.value));
  return tokens.map((token) => token.type === "note"
    ? { ...token, value: transposeChord(token.value, semitones, spell, docStyle) }
    : token);
}

/** Split text into note and text tokens. Joining every token value reproduces the input. */
export function parseTokens(text: string): Token[] {
  const spans: Span[] = [];
  let offset = 0;
  for (const line of text.split("\n")) {
    for (const s of scanLine(line)) spans.push({ start: s.start + offset, end: s.end + offset });
    offset += line.length + 1;
  }

  const tokens: Token[] = [];
  let last = 0;
  for (const span of spans) {
    pushTextTokens(tokens, text.slice(last, span.start));
    tokens.push({ type: "note", value: text.slice(span.start, span.end) });
    last = span.end;
  }
  pushTextTokens(tokens, text.slice(last));
  return tokens;
}

/**
 * Transpose every chord in `text` from `fromKey` to `toKey`.
 *
 * `mode` is the mode of the source key; the target keeps the same mode and uses it to spell notes
 * (e.g. Eb major vs D# minor). `null` means no key-aware spelling: accidentals fall back to flats or
 * sharps depending on the target key. Throws when either key name is invalid.
 */
export function transposeText(text: string, fromKey: string, toKey: string, mode: KeyMode | null = null): string {
  const semitones = getSemitones(fromKey, toKey);
  if (semitones === 0) return text;
  return transposeTokens(parseTokens(text), semitones, toKey, mode)
    .map((t) => t.value)
    .join("");
}

/**
 * Transpose already parsed tokens (see {@link parseTokens}). `mode` has the same meaning as in
 * {@link transposeText}: the mode of the source key, `null` for no key-aware spelling. Throws when
 * either key name is invalid.
 */
export function transposeParsedTokens(
  tokens: Token[],
  fromKey: string,
  toKey: string,
  mode: KeyMode | null = null,
): Token[] {
  const semitones = getSemitones(fromKey, toKey);
  return semitones === 0 ? tokens : transposeTokens(tokens, semitones, toKey, mode);
}
