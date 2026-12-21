import assert from "node:assert/strict";
import test from "node:test";
import { applySheetEventEdit, splitSheetMeasure, updateSheetMeasureStructure } from "@/lib/sheet/edits";
import type { SheetEvent, SheetMeasure, SheetPitch } from "@/lib/sheet/types";

const pitch = (step: SheetPitch["step"]): SheetPitch => ({ step, alter: 0, octave: 4 });
const event = (id: string, onset: number, duration: number, step: SheetPitch["step"], staff = "1", voice = "1"): SheetEvent => ({
  id, staff, voice, onset, duration, pitches: [pitch(step)],
});
const score = (...events: SheetEvent[]): SheetMeasure[] => [{ number: "1", playbackBeats: 4, events }];

test("changes a pitch without moving the score clock", () => {
  const result = applySheetEventEdit(score(event("a", 0, 1, "C")), "a", { pitches: [pitch("D")] });
  assert.equal(result[0].events[0].onset, 0);
  assert.deepEqual(result[0].events[0].pitches, [pitch("D")]);
});

test("ripples later events in the same lane by default", () => {
  const result = applySheetEventEdit(score(event("a", 0, 1, "C"), event("b", 1, 1, "D"), event("other", 1, 1, "G", "2")), "a", {
    duration: 2,
  });
  assert.equal(result[0].events.find(({ id }) => id === "b")?.onset, 2);
  assert.equal(result[0].events.find(({ id }) => id === "other")?.onset, 1);
  assert.equal(result[0].playbackBeats, 4);
});

test("shortening an event ripples the following event earlier", () => {
  const result = applySheetEventEdit(score(event("a", 0, 2, "C"), event("b", 2, 1, "D")), "a", { duration: 1 });
  assert.equal(result[0].events.find(({ id }) => id === "b")?.onset, 1);
});

test("keep mode reports an overlap instead of corrupting the lane", () => {
  assert.throws(
    () => applySheetEventEdit(score(event("a", 0, 1, "C"), event("b", 1, 1, "D")), "a", { duration: 2, mode: "keep" }),
    /chồng lên nốt kế tiếp/,
  );
});

test("turns an event into a rest while preserving its duration", () => {
  const result = applySheetEventEdit(score(event("a", 0, 1, "C")), "a", { rest: true });
  assert.deepEqual(result[0].events[0].pitches, []);
  assert.equal(result[0].events[0].duration, 1);
});

test("preserves a chord as one simultaneous event when changing duration", () => {
  const chord = event("chord", 0, 1, "C");
  chord.pitches.push(pitch("E"));
  const result = applySheetEventEdit(score(chord), "chord", { duration: 2 });
  assert.equal(result[0].events[0].pitches.length, 2);
  assert.equal(result[0].events[0].duration, 2);
});

test("ripple moves a note through the vạch nhịp and leaves the other voice at the same absolute time", () => {
  const measures = [
    { number: "1", playbackBeats: 2, events: [event("a", 0, 2, "C"), event("other", 1, 1, "F", "1", "2")] },
    { number: "2", playbackBeats: 2, events: [event("b", 0, 1, "D"), event("c", 1, 1, "E"), event("other2", 0, 2, "G", "1", "2")] },
  ];
  const result = applySheetEventEdit(measures, "a", { duration: 1 });
  assert.equal(result[0].events.find(({ id }) => id === "b")?.onset, 1);
  assert.equal(result[1].events.find(({ id }) => id === "c")?.onset, 0);
  assert.equal(result[1].events.find(({ id }) => id === "other2")?.onset, 0);
  assert.equal(result[0].playbackBeats, 2);
  assert.equal(result[1].playbackBeats, 2);
});

test("lengthening across a bar creates a tied continuation without shifting the other lane", () => {
  const measures = [
    { number: "1", playbackBeats: 2, events: [event("a", 1, 1, "C")] },
    { number: "2", playbackBeats: 2, events: [event("b", 0, 1, "D"), event("other", 0, 2, "F", "1", "2")] },
  ];
  const result = applySheetEventEdit(measures, "a", { duration: 2 });
  assert.equal(result[0].events[0].pitches[0].tie, "start");
  const continuation = result[1].events.find(({ pitches }) => pitches[0]?.tie === "stop");
  assert.equal(continuation?.onset, 0);
  assert.equal(continuation?.duration, 1);
  assert.equal(result[1].events.find(({ id }) => id === "b")?.onset, 1);
  assert.equal(result[1].events.find(({ id }) => id === "other")?.onset, 0);
  assert.throws(() => applySheetEventEdit(measures, "a", { duration: 2, mode: "keep" }), /chồng lên/);
});

test("keeps ending and repeat endpoints when splitting and ties an overlapping note", () => {
  const measures = [{ ...score(event("a", 0, 4, "C", "1", "2"), event("pivot", 2, 2, "E"))[0],
    repeatStart: true, repeatEnd: 2, ending: [1] }];
  const [left, right] = splitSheetMeasure(measures, 0, "pivot");
  assert.equal(left.repeatStart, true);
  assert.equal(left.repeatEnd, undefined);
  assert.equal(right.repeatEnd, 2);
  assert.equal(right.repeatStart, undefined);
  assert.deepEqual(right.ending, [1]);
  assert.equal(left.events[0].pitches[0].tie, "start");
  assert.equal(right.events[0].pitches[0].tie, "stop");
  assert.equal(right.events.find(({ id }) => id === "pivot")?.onset, 0);
  assert.deepEqual(updateSheetMeasureStructure([left, right], 0, { timeSignature: { beats: 2, beatType: 4 } })[0].ending, [1]);
});
