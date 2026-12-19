import assert from "node:assert/strict";
import test from "node:test";
import { CHROMATIC_SCALE } from "@/constants/musical-keys";
import { detectKey, detectKeyFromPitchClasses } from "@/lib/detect-key";
import { createSheetTransposer, detectSheetKey, formatSheetEvents, formatSheetPitch, type SheetTransposition } from "@/lib/sheet/transpose";
import type { Token } from "@/lib/transpose";
import type { SheetEvent, SheetPart, SheetPitch } from "@/lib/sheet/types";

function transposeSheetPitch(source: SheetPitch, options: SheetTransposition): SheetPitch {
  return createSheetTransposer(options)(source);
}

function pitch(step: SheetPitch["step"], octave = 4, alter = 0): SheetPitch {
  return { step, octave, alter };
}

function event(id: string, onset: number, pitches: SheetPitch[], duration = 1): SheetEvent {
  return { id, staff: "1", voice: "1", onset, duration, pitches };
}

test("transposes written pitches across octave boundaries and preserves the octave of enharmonic notes", () => {
  const minorUp = { from: "E", to: "G", mode: "minor", direction: "up" } as const;
  assert.equal(formatSheetPitch(transposeSheetPitch(pitch("B", 4), minorUp), "solfege"), "Rê5");
  assert.equal(formatSheetPitch(transposeSheetPitch(pitch("F", 4, 1), minorUp), "solfege"), "La4");
  assert.equal(formatSheetPitch(transposeSheetPitch(pitch("D", 4, 1), minorUp), "western"), "F#4");
  const leadingTone = { from: "B", to: "C#", mode: "minor", direction: "up" } as const;
  assert.deepEqual(transposeSheetPitch(pitch("A", 4, 1), leadingTone), pitch("B", 4, 1));
  assert.deepEqual(transposeSheetPitch(pitch("B", 4), { ...minorUp, direction: "down" }), pitch("D", 4));
  assert.deepEqual(transposeSheetPitch(pitch("C", 5, -1), { ...minorUp, to: "E" }), pitch("C", 5, -1));
  assert.deepEqual(transposeSheetPitch(pitch("E", 4), { from: "C", to: "C#", mode: "major", direction: "up" }), pitch("E", 4, 1));
  assert.deepEqual(transposeSheetPitch(pitch("C", 4, 1), { from: "C#", to: "Db", mode: "major", direction: "down" }), pitch("D", 4, -1));
  assert.deepEqual(transposeSheetPitch(pitch("G", 4, -1), { from: "Gb", to: "F#", mode: "major", direction: "up" }), pitch("F", 4, 1));
  assert.deepEqual(transposeSheetPitch(pitch("C", 4, -1), { from: "C", to: "D", mode: "major", direction: "up" }), pitch("D", 4, -1));
});

test("keeps the exact semitone interval for every tonic pair and spelling", () => {
  const stepValue = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const absolute = (note: SheetPitch) => note.octave * 12 + stepValue[note.step] + note.alter;
  for (const [fromIndex, from] of CHROMATIC_SCALE.entries()) {
    for (const [toIndex, to] of CHROMATIC_SCALE.entries()) {
      const up = (toIndex - fromIndex + 12) % 12;
      for (const mode of [null, "major", "minor"] as const) {
        for (const direction of ["up", "down"] as const) {
          const shift = direction === "down" && up !== 0 ? up - 12 : up;
          for (const step of Object.keys(stepValue) as SheetPitch["step"][]) {
            for (const alter of [-2, -1, 0, 1, 2]) {
              const source = pitch(step, 4, alter);
              const output = transposeSheetPitch(source, { from, to, mode, direction });
              assert.equal(absolute(output), absolute(source) + shift);
              assert.equal(Number.isInteger(output.octave), true);
            }
          }
        }
      }
    }
  }
});

test("writes simultaneous notes as chords and preserves rests and successive grace notes", () => {
  const events = [
    event("e", 2, []),
    event("c", 1, [pitch("C"), pitch("E")]),
    event("b", 1, [pitch("B", 3)], 0),
    event("a", 1, [pitch("A", 3)], 0),
    event("d", 1, [pitch("G")]),
  ];
  assert.equal(formatSheetEvents(events, "western"), "B3 A3 [C4 E4 G4] —");
  assert.equal(formatSheetEvents(events, "solfege"), "Si3 La3 [Đô4 Mi4 Sol4] —");
  assert.equal(formatSheetEvents(events, "western", {
    from: "C", to: "F", mode: "major", direction: "up",
  }), "E4 D4 [F4 A4 C5] —");
});

test("uses a declared key, asks for a choice when a signature lacks mode, and infers a clear minor melody", () => {
  const melody = [
    pitch("E"), pitch("F", 4, 1), pitch("G"), pitch("A"),
    pitch("B"), pitch("C", 5), pitch("D", 5), pitch("E", 5),
  ];
  const events = melody.map((note, index) => event(String(index), index, [note]));
  const part: SheetPart = { id: "P1", name: "Melody", measures: [{ number: "1", events }] };
  assert.match(formatSheetEvents(events, "solfege", { from: "E", to: "G", mode: "minor", direction: "up" }),
    /^Sol4 La4 Sib4 Đô5 Rê5 Mib5 Fa5 Sol5$/);
  assert.deepEqual(detectSheetKey(part), { tonic: "E", mode: "minor", source: "detected", suggestions: [] });
  assert.equal(detectSheetKey(part, { voice: "2" }).source, null);

  part.measures[0].key = { fifths: -2, mode: "major" };
  assert.deepEqual(detectSheetKey(part), { tonic: "Bb", mode: "major", source: "signature", suggestions: [] });
  part.measures[0].key = { fifths: -2, mode: null };
  assert.deepEqual(detectSheetKey(part), {
    tonic: null, mode: null, source: "suggestion",
    suggestions: [{ tonic: "Bb", mode: "major" }, { tonic: "G", mode: "minor" }],
  });
});

test("detects a key from pitch classes exactly like the note-token path", () => {
  const melodies = [
    [],
    [0, 4],
    [4, 6, 7, 9, 11, 0, 2, 4],
    [0, 2, 4, 5, 7, 9, 11, 0],
    [9, 11, 0, 2, 4, 5, 8, 9],
    [2, 4, 6, 7, 9, 11, 1, 2, 2, 7, 2],
    [7, 7, 0, 0, 2, 2, 7, 5, 5, 4, 4, 2, 2, 0],
    [1, 3, 5, 6, 8, 10, 0, 1],
  ];
  for (const pitchClasses of melodies) {
    const tokens: Token[] = pitchClasses.map((pitchClass) => ({ type: "note", value: CHROMATIC_SCALE[pitchClass] }));
    assert.deepEqual(detectKeyFromPitchClasses(pitchClasses), detectKey("", tokens), pitchClasses.join(","));
  }
});

test("rejects an invalid key before transposing", () => {
  assert.throws(
    () => createSheetTransposer({ from: "H", to: "C", mode: null, direction: "up" }),
    /Tone không hợp lệ: H/,
  );
  // The transposer spells from the tonic letters, so it keeps the strict uppercase ASCII names.
  for (const to of ["c", "E♭", " C"]) {
    assert.throws(() => createSheetTransposer({ from: "C", to, mode: null, direction: "up" }), /Tone không hợp lệ/, to);
  }
});

test("leaves pitches unchanged without a transposition", () => {
  assert.deepEqual(createSheetTransposer()(pitch("F", 4, 1)), pitch("F", 4, 1));
});
