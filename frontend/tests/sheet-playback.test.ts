import assert from "node:assert/strict";
import test from "node:test";
import { startMeasurePlayback } from "@/lib/sheet/playback";
import type { SheetEvent } from "@/lib/sheet/types";

class FakeParam {
  value = 0;
  setValueAtTime(value: number) { this.value = value; }
  linearRampToValueAtTime(value: number) { this.value = value; }
}
class FakeNode {
  connect() { return this; }
  disconnect() {}
}
class FakeGain extends FakeNode { gain = new FakeParam(); }
class FakeOscillator extends FakeNode {
  type = "";
  frequency = new FakeParam();
  starts: number[] = [];
  stops: number[] = [];
  start(at: number) { this.starts.push(at); }
  stop(at?: number) { this.stops.push(at ?? -1); }
}
class FakeContext {
  currentTime = 10;
  destination = new FakeNode();
  oscillators: FakeOscillator[] = [];
  createOscillator() { const node = new FakeOscillator(); this.oscillators.push(node); return node as unknown as OscillatorNode; }
  createGain() { return new FakeGain() as unknown as GainNode; }
}
const note = (id: string, onset: number, duration: number, step: "C" | "D" | "E" | "F" | "G" | "A" | "B", octave = 4): SheetEvent => ({
  id, staff: "1", voice: "1", onset, duration, pitches: [{ step, alter: 0, octave }],
});

test("schedules beats, preserves rests, and tracks active pitched events", () => {
  const context = new FakeContext();
  const playback = startMeasurePlayback(context as unknown as AudioContext, [note("a", 0, 1, "C"), { ...note("rest", 1, 1, "C"), pitches: [] }, note("b", 2, 0.5, "E")], 60);
  assert.equal(context.oscillators.length, 2);
  context.currentTime = 10.2;
  assert.deepEqual(playback.getActiveEventIds(), ["a"]);
  context.currentTime = 11.2;
  assert.deepEqual(playback.getActiveEventIds(), []);
  context.currentTime = 12.2;
  assert.deepEqual(playback.getActiveEventIds(), ["b"]);
  context.currentTime = 12.61;
  assert.equal(playback.isFinished(), true);
});

test("maps pitch and applies a full two-semitone transposition", () => {
  const context = new FakeContext();
  startMeasurePlayback(context as unknown as AudioContext, [note("c", 0, 1, "C")], 60, { from: "C", to: "D", mode: "major", direction: "up" });
  assert.equal(Math.round(context.oscillators[0].frequency.value), 294); // D4
});

test("keeps simultaneous chord notes and gives grace notes a preview", () => {
  const context = new FakeContext();
  const chord = { ...note("chord", 0, 1, "C"), pitches: [{ step: "C" as const, alter: 0, octave: 4 }, { step: "G" as const, alter: 0, octave: 4 }] };
  const playback = startMeasurePlayback(context as unknown as AudioContext, [chord, note("grace", 1, 0, "A")], 60);
  assert.equal(context.oscillators.length, 3);
  context.currentTime = 10.2;
  assert.deepEqual(playback.getActiveEventIds(), ["chord"]);
  context.currentTime = 11.04;
  assert.deepEqual(playback.getActiveEventIds(), ["chord", "grace"]);
  assert.equal(context.oscillators[2].stops[0], context.oscillators[0].stops[0]);
});

test("updates note timing at a different BPM and stops scheduled notes", () => {
  const context = new FakeContext();
  const playback = startMeasurePlayback(context as unknown as AudioContext, [note("a", 0, 1, "C"), note("b", 1, 1, "E")], 120);
  assert.equal(context.oscillators[1].starts[0] - context.oscillators[0].starts[0], 0.5);
  playback.stop();
  assert.equal(playback.isFinished(), true);
  assert.deepEqual(playback.getActiveEventIds(), []);
  assert.ok(context.oscillators.every(({ stops }) => stops.at(-1) === -1));
});

test("plays successive grace notes before the principal note instead of mixing them together", () => {
  const context = new FakeContext();
  startMeasurePlayback(context as unknown as AudioContext, [
    note("first", 0, 0, "C"), note("second", 0, 0, "D"), note("principal", 0, 1, "E"),
  ], 90);
  const [first, second, principal] = context.oscillators;
  assert.ok(first.starts[0] < second.starts[0]);
  assert.equal(first.stops[0], second.starts[0]);
  assert.equal(second.stops[0], principal.starts[0]);
});
