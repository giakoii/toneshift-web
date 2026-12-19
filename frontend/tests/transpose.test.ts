import { deepStrictEqual, equal, ok, throws } from "node:assert/strict";
import { test } from "node:test";
import { CHROMATIC_SCALE, FLAT_SCALE } from "@/constants/musical-keys";
import { parseTokens, readNote, transposeParsedTokens, transposeText } from "@/lib/transpose";

const notes = (text: string) => parseTokens(text).filter((t) => t.type === "note").map((t) => t.value);

test("parsing chord-like words with many digits stays linear (ReDoS regression)", () => {
  // Before the fix one such 24-char word took 30–450 ms, so 50 of them took several seconds.
  const line = Array.from({ length: 50 }, () => `C${"1".repeat(22)}x`).join(" ");
  const start = performance.now();
  parseTokens(line);
  ok(performance.now() - start < 300, "a line of 50 pathological words is too slow");
});

test("recognises chord qualities as before", () => {
  deepStrictEqual(readNote("C13"), { pitchClass: 0, quality: "13", solfege: false, hasBass: false });
  deepStrictEqual(readNote("Am7b5"), { pitchClass: 9, quality: "m7b5", solfege: false, hasBass: false });
  deepStrictEqual(readNote("C7(b9)"), { pitchClass: 0, quality: "7(b9)", solfege: false, hasBass: false });
  deepStrictEqual(readNote("F#m7/C#"), { pitchClass: 6, quality: "m7", solfege: false, hasBass: true });
  deepStrictEqual(readNote("Sol#m"), { pitchClass: 8, quality: "m", solfege: true, hasBass: false });
  deepStrictEqual(readNote("Đô7"), { pitchClass: 0, quality: "7", solfege: true, hasBass: false });
  equal(readNote("C1x"), null);
});

test("tokens only use note and text types and reproduce the input", () => {
  const sample = "Intro: C G/B | Am - F\r\nEm về [G] phố 7/8 a-b\n\n{key: C}\nF#m7/C# C7(b9)";
  const tokens = parseTokens(sample);
  equal(tokens.map((t) => t.value).join(""), sample);
  ok(tokens.every((t) => t.type === "note" || t.type === "text"));
  ok(tokens.every((t) => t.value !== ""));
  ok(tokens.some((t) => t.type === "note"));
  equal(parseTokens("").length, 0);
  deepStrictEqual(notes("C G/B | Am - F"), ["C", "G/B", "Am", "F"]);
});

test("throws on invalid key names", () => {
  throws(() => transposeText("C G", "H", "D"), /Tone không hợp lệ: H/);
  throws(() => transposeText("C G", "C", "x"), /Tone không hợp lệ/);
  throws(() => transposeParsedTokens(parseTokens("C G"), "C", "Z"), /Tone không hợp lệ/);
});

test("transposes known chord sheets", () => {
  equal(transposeText("C G Am F", "C", "D"), "D A Bm G");
  equal(transposeText("Đô Rê Mi", "C", "D"), "Rê Mi Fa#");
  // "Em" beside explicit markers is a lyric word and stays untouched.
  equal(transposeText("[C] Em về [G] phố", "C", "D"), "[D] Em về [A] phố");
  equal(transposeText("C G/B Am7", "C", "C"), "C G/B Am7");
  equal(transposeText("C F G", "C", "Bb"), "Bb Eb F");
  equal(transposeText("C F G", "C", "A#"), "Bb Eb F");
  equal(transposeText("C F G", "C", "E♭"), "Eb Ab Bb");
});

test("transposeParsedTokens matches transposeText", () => {
  const text = "C G Am F\nlời ca [Em] nữa";
  const joined = transposeParsedTokens(parseTokens(text), "C", "E", "major").map((t) => t.value).join("");
  equal(joined, transposeText(text, "C", "E", "major"));
});

test("sharp/flat fallback without a mode equals the old hard-coded flat target set", () => {
  const oldFlatTargets = new Set(["F", "A#", "D#", "G#", "C#"]);
  const flatToSharp: Record<string, string> = { Db: "C#", Eb: "D#", Gb: "F#", Ab: "G#", Bb: "A#" };
  const line = CHROMATIC_SCALE.join(" ");

  for (const target of [...CHROMATIC_SCALE, "Db", "Eb", "Gb", "Ab", "Bb"]) {
    const semitones = CHROMATIC_SCALE.indexOf(flatToSharp[target] ?? target);
    const names = oldFlatTargets.has(flatToSharp[target] ?? target) ? FLAT_SCALE : CHROMATIC_SCALE;
    const expected = CHROMATIC_SCALE.map((_, pc) => names[(pc + semitones) % 12]).join(" ");
    equal(transposeText(line, "C", target), expected, `target ${target}`);
  }
});
