import { isTablatureLine, type Token } from "@/lib/transpose";

/** Splits a flat token list into lines, matching `text.split(/\r?\n/)`. */
export function splitTokensByLine(tokens: Token[]): Token[][] {
  const lines: Token[][] = [[]];

  for (const token of tokens) {
    if (token.type === "text" && token.value.includes("\n")) {
      token.value.split("\n").forEach((part, index) => {
        if (index > 0) lines.push([]);
        if (part) lines[lines.length - 1].push({ type: "text", value: part });
      });
    } else {
      lines[lines.length - 1].push(token);
    }
  }

  // A "\r" directly before a line break belongs to the break, not to the line.
  for (const line of lines.slice(0, -1)) {
    const last = line.at(-1);
    if (last?.type === "text" && last.value.endsWith("\r")) {
      const value = last.value.slice(0, -1);
      if (value) line[line.length - 1] = { type: "text", value };
      else line.pop();
    }
  }

  return lines;
}

// Unbracketed section names, as in "Verse:" or "Intro: C G Am F".
const SECTION_NAME = "(?:intro|outro|verse|chorus|pre-?chorus|bridge|solo|coda|interlude|đk|dk|điệp khúc|phiên khúc|dạo đầu|gian tấu|kết)";
const SECTION_LABEL = new RegExp(`^\\s*${SECTION_NAME}(?![\\p{L}])(?:\\s*\\d+)?\\s*[:.]?`, "iu");
const SECTION_HEADING = new RegExp(`${SECTION_LABEL.source}\\s*$`, "iu");

/** A line holding only chords, symbols, repeat marks such as "x2" and a leading section name. */
export function isChordLine(tokens: Token[]): boolean {
  return tokens.some((token) => token.type === "note") && tokens.every((token, index) => {
    if (token.type === "note") return true;
    const text = index ? token.value : token.value.replace(SECTION_LABEL, "");
    return !/\p{L}/u.test(text.replace(/(?:x\s*\d+|\d+\s*x)/gi, ""));
  });
}

export type ViewMode = "both" | "chords" | "lyrics";

const DIRECTIVE_LINE = /^\s*\{[^{}]*\}\s*$/;
const SECTION_LINE = /^\s*\[[^[\]]+\]:?\s*$/;
const NOTE_MARK = "\u0000";
// Brackets left around removed chords, e.g. "[Am]" or "(C - G)".
const CHORD_BRACKETS = /[[(][^\p{L}[\]()]*\u0000[^\p{L}[\]()]*[\])]/gu;

const lineText = (tokens: Token[]) => tokens.map((token) => token.value).join("");

/** Returns the line as shown in the view, or null when the view hides it. */
function filterLine(line: Token[], view: "chords" | "lyrics"): Token[] | null {
  const text = lineText(line);
  const hasNotes = line.some((token) => token.type === "note");
  // Blank lines, ChordPro directives and section headers give both views their structure.
  if (!text.trim() || DIRECTIVE_LINE.test(text) || (!hasNotes && (SECTION_LINE.test(text) || SECTION_HEADING.test(text)))) return line;

  if (view === "chords") {
    if (isTablatureLine(text) || isChordLine(line)) return line;
    const notes = line.filter((token) => token.type === "note");
    if (!notes.length) return null;
    return notes.flatMap((note, index): Token[] => index ? [{ type: "text", value: " " }, note] : [note]);
  }

  if (isTablatureLine(text) || isChordLine(line)) return null;
  if (!hasNotes) return line;
  const lyric = line
    .map((token) => token.type === "note" ? NOTE_MARK : token.value)
    .join("")
    .replace(CHORD_BRACKETS, "")
    .replaceAll(NOTE_MARK, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  return lyric ? [{ type: "text", value: lyric }] : null;
}

/** Keeps only the chords or only the lyrics; "both" returns the tokens untouched. */
export function filterTokensByView(tokens: Token[], view: ViewMode): Token[] {
  if (view === "both") return tokens;

  const lines: Token[][] = [];
  for (const line of splitTokensByLine(tokens)) {
    const shown = filterLine(line, view);
    if (!shown) continue;
    const blank = !lineText(shown).trim();
    // Hidden lines must not leave runs of blank lines behind.
    if (blank && (!lines.length || !lineText(lines[lines.length - 1]).trim())) continue;
    lines.push(shown);
  }
  if (lines.length && !lineText(lines[lines.length - 1]).trim()) lines.pop();

  return lines.flatMap((line, index): Token[] => index ? [{ type: "text", value: "\n" }, ...line] : line);
}

/** Stanzas of blocks of lines; a block is a chord line with its lyric line, or a single line. */
export function groupStanzas(tokens: Token[]): Token[][][][] {
  const stanzas: Token[][][][] = [[]];
  let chordsAbove = false;

  for (const line of splitTokensByLine(tokens)) {
    const stanza = stanzas[stanzas.length - 1];
    if (!lineText(line).trim()) {
      if (stanza.length) stanzas.push([]);
      chordsAbove = false;
      continue;
    }
    const chords = isChordLine(line);
    if (chordsAbove && !chords) stanza[stanza.length - 1].push(line);
    else stanza.push([line]);
    chordsAbove = chords;
  }

  return stanzas.filter((stanza) => stanza.length);
}
