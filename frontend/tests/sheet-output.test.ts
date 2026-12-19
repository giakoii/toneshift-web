import assert from "node:assert/strict";
import test from "node:test";
import { allKeys, createOutput, keyOptions, majorKeys, makeDownloadName, minorKeys, sanitizeFileStem, specificKeyLabel } from "@/lib/sheet/output";
import type { SheetEvent, SheetMeasure, SheetPart, SheetPitch } from "@/lib/sheet/types";

function pitch(step: SheetPitch["step"], octave = 4, alter = 0): SheetPitch {
  return { step, octave, alter };
}

function note(id: string, staff: string, voice: string, step: SheetPitch["step"]): SheetEvent {
  return { id, staff, voice, onset: 0, duration: 1, pitches: [pitch(step)] };
}

function measures(events: (SheetEvent[] | null)[]): SheetMeasure[] {
  return events.map((list, index) => ({ number: String(index + 1), events: list ?? [] }));
}

function part(list: SheetMeasure[]): SheetPart {
  return { id: "P1", name: "Part", measures: list };
}

test("writes a single lane as rows of four measures including empty measures", () => {
  const steps = ["C", "D", "E", "F", "G"] as const;
  const bars = measures(steps.map((step, index) => (index === 2 ? null : [note(String(index), "1", "1", step)])));
  assert.equal(createOutput(part(bars), "western"), "| C4 | D4 |  | F4 |\n| G4 |");
  assert.equal(createOutput(part(bars), "solfege"), "| Đô4 | Rê4 |  | Fa4 |\n| Sol4 |");
  assert.equal(
    createOutput(part(bars), "western", { from: "C", to: "D", mode: "major", direction: "up" }),
    "| D4 | E4 |  | G4 |\n| A4 |",
  );
});

test("writes each staff and voice lane separately, splitting at gaps and after four measures", () => {
  const bars = measures([
    [note("a1", "1", "1", "C"), note("b1", "2", "1", "G")],
    [note("a2", "1", "1", "D")],
    [note("a3", "1", "1", "E")],
    [note("a4", "1", "1", "F")],
    [note("a5", "1", "1", "G")],
    [note("b6", "2", "1", "A")],
    [note("a7", "1", "1", "B")],
  ]);
  assert.equal(createOutput(part(bars), "western"), [
    "Khuông 1 · Bè 1",
    "Ô 1 | C4 | D4 | E4 | F4 |",
    "Ô 5 | G4 |",
    "Ô 7 | B4 |",
    "",
    "Khuông 2 · Bè 1",
    "Ô 1 | G4 |",
    "Ô 6 | A4 |",
  ].join("\n"));
});

test("sanitizes file stems for every platform", () => {
  assert.equal(sanitizeFileStem("  Bài hát: <Mới>?  "), "Bài hát Mới");
  assert.equal(sanitizeFileStem("a/b\\c|d*e\"f"), "abcdef");
  assert.equal(sanitizeFileStem("..Tên.. "), "Tên");
  assert.equal(sanitizeFileStem("a\u0000b\u200Bc"), "abc");
  assert.equal(sanitizeFileStem(" . ? "), "");
  assert.equal(sanitizeFileStem("CON"), "_CON");
  assert.equal(sanitizeFileStem("con.txt"), "_con.txt");
  assert.equal(sanitizeFileStem("lpt1"), "_lpt1");
  assert.equal(sanitizeFileStem("Console"), "Console");

  const limited = sanitizeFileStem("é".repeat(200));
  assert.equal(new TextEncoder().encode(limited).length, 240);
  assert.equal(limited, "é".repeat(120));
  assert.equal(sanitizeFileStem("é".repeat(119) + "ab😀"), "é".repeat(119) + "ab");
  assert.equal(sanitizeFileStem("x".repeat(239) + "é"), "x".repeat(239));
});

test("names the downloaded file after the output mode", () => {
  assert.equal(makeDownloadName("Song", "original"), "Song-not-goc.txt");
  assert.equal(makeDownloadName("Song", "transpose"), "Song-doi-tone.txt");
});

test("lists keys for the mode and keeps a selection that is not in the list", () => {
  assert.deepEqual(keyOptions("major", "").map(({ value }) => value), majorKeys);
  assert.deepEqual(keyOptions("minor", "").map(({ value }) => value), minorKeys);
  assert.deepEqual(keyOptions(null, "").map(({ value }) => value), allKeys);
  assert.deepEqual(keyOptions("minor", "Db").at(-1), { value: "Db", label: "D♭ (Rê♭ thứ)" });
  assert.equal(keyOptions("minor", "Db").length, minorKeys.length + 1);
  assert.equal(keyOptions("major", "C").length, majorKeys.length);
});

test("labels a key in Western and Vietnamese names", () => {
  assert.equal(specificKeyLabel("Bb", "major"), "B♭ (Si♭ trưởng)");
  assert.equal(specificKeyLabel("C#", null), "C♯ (Đô♯)");
  assert.equal(specificKeyLabel("F#", "minor"), "F♯ (Fa♯ thứ)");
  assert.equal(specificKeyLabel("C", "major"), "C (Đô trưởng)");
  assert.equal(specificKeyLabel("Cb", null), "C♭ (Đô♭)");
});
