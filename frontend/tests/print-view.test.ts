import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { filterTokensByView, groupStanzas, isChordLine, splitTokensByLine, type ViewMode } from "@/lib/token-lines";
import { parseTokens } from "@/lib/transpose";

const song = "{key: Am}\n[Verse]\nAm    F   x2\nMột chiều mưa\n\n[C] Em đi [G] xa\nChỉ có lời";
const shown = (text: string, view: ViewMode) =>
  filterTokensByView(parseTokens(text), view).map((token) => token.value).join("");

test("shows both, chords only, or lyrics only", () => {
  equal(shown(song, "both"), song);
  equal(shown(song, "chords"), "{key: Am}\n[Verse]\nAm    F   x2\n\nC G");
  equal(shown(song, "lyrics"), "{key: Am}\n[Verse]\nMột chiều mưa\n\nEm đi xa\nChỉ có lời");
});

test("drops brackets around removed chords and leftover blank lines", () => {
  equal(shown("Am F\n\nC G\n\nla la (C - G) la\n\nDm", "lyrics"), "la la la");
  equal(shown("Am F C G", "lyrics"), "");
});

test("chord tokens stay marked after filtering", () => {
  const notes = filterTokensByView(parseTokens("[C] Em đi [G] xa"), "chords").filter((token) => token.type === "note");
  deepStrictEqual(notes.map((token) => token.value), ["C", "G"]);
});

test("hides labelled chord lines in lyrics view and keeps unbracketed headings", () => {
  const labelled = "Intro: C G Am F (x2)\nVerse:\nAm F\nem đi\nĐK 2: C G\nSolo mình ta";
  equal(shown(labelled, "lyrics"), "Verse:\nem đi\nSolo mình ta");
  equal(shown(labelled, "chords"), "Intro: C G Am F (x2)\nVerse:\nAm F\nĐK 2: C G");
});

test("recognises chord-only lines", () => {
  const lines = splitTokensByLine(parseTokens("Am  F (x2)\n[C] lời\nchỉ lời"));
  deepStrictEqual(lines.map(isChordLine), [true, false, false]);
});

test("keeps each chord line with its lyric inside its stanza", () => {
  const stanzas = groupStanzas(parseTokens("Am F\nmột dòng\nC G\nhai dòng\n\n\nDm G\n"));
  deepStrictEqual(
    stanzas.map((blocks) => blocks.map((lines) => lines.map((line) => line.map((token) => token.value).join("")))),
    [[["Am F", "một dòng"], ["C G", "hai dòng"]], [["Dm G"]]],
  );
});
