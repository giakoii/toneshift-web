import assert from "node:assert/strict";
import test from "node:test";
import { startMeasurePlayback, startScorePlayback } from "@/lib/sheet/playback";
import type { SheetEvent, SheetMeasure, SheetPitch } from "@/lib/sheet/types";

class FakeParam {
  value = 0;
  setValueAtTime(value: number) { this.value = value; }
  linearRampToValueAtTime(value: number) { this.value = value; }
}
class FakeNode {
  disconnected = false;
  connect() { return this; }
  disconnect() { this.disconnected = true; }
}
class FakeGain extends FakeNode { gain = new FakeParam(); }
class FakeOscillator extends FakeNode {
  onended: (() => void) | null = null;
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

test("keeps score timing across leading silence, an empty measure and trailing silence", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = new FakeContext();
  const playback = startScorePlayback(context as unknown as AudioContext, [
    { number: "0", events: [note("a", 0, 1, "C")], playbackBeats: 1 },
    { number: "1", events: [], playbackBeats: 3 },
    {
      number: "2",
      events: [
        { ...note("rest", 0, 1, "E"), pitches: [] },
        note("b", 1, 2, "E"),
      ],
      playbackBeats: 4,
    },
    { number: "3", events: [], playbackBeats: 2 },
  ], 60);

  assert.equal(context.oscillators.length, 1);
  assert.equal(Math.round(context.oscillators[0].frequency.value), 262);
  context.currentTime = 10.2;
  assert.equal(playback.getMeasureIndex(), 0);
  assert.deepEqual(playback.getActiveEventIds(), ["a"]);
  context.currentTime = 11.1;
  assert.equal(playback.getMeasureIndex(), 1);
  assert.deepEqual(playback.getActiveEventIds(), []);
  context.currentTime = 14.1;
  assert.equal(playback.getMeasureIndex(), 2);
  assert.deepEqual(playback.getActiveEventIds(), []);
  context.currentTime = 15.045;
  t.mock.timers.tick(5045);
  assert.equal(context.oscillators.length, 2);
  assert.equal(context.oscillators[1].starts[0], 15.1);
  assert.equal(context.oscillators[1].stops[0], 17.1);
  context.currentTime = 15.1;
  assert.deepEqual(playback.getActiveEventIds(), ["b"]);
  context.currentTime = 18.1;
  assert.equal(playback.getMeasureIndex(), 3);
  assert.deepEqual(playback.getActiveEventIds(), []);
  assert.equal(playback.isFinished(), false);
  context.currentTime = 20.1;
  assert.equal(playback.isFinished(), true);
});

test("uses legacy event durations at the BPM and transposes each measure without a boundary gap", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = new FakeContext();
  const playback = startScorePlayback(context as unknown as AudioContext, [
    { number: "1", events: [note("a", 0, 1, "C")] },
    { number: "2", events: [note("b", 0, 0.5, "B")] },
  ], 120, { from: "C", to: "D", mode: "major", direction: "up" });
  assert.equal(Math.round(context.oscillators[0].frequency.value), 294);
  context.currentTime = 10.54;
  t.mock.timers.tick(540);
  assert.equal(context.oscillators[1].starts[0], context.oscillators[0].stops[0]);
  assert.equal(Math.round(context.oscillators[1].frequency.value), 554);
  context.currentTime = 10.6;
  assert.equal(playback.getMeasureIndex(), 1);
  assert.deepEqual(playback.getActiveEventIds(), ["b"]);
  context.currentTime = 10.85;
  assert.equal(playback.isFinished(), true);
});

test("keeps the next bar on the beat when the browser timer runs late", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = new FakeContext();
  const playback = startScorePlayback(context as unknown as AudioContext, [
    { number: "1", events: [note("a", 0, 1, "C")] },
    { number: "2", events: [note("b", 0, 1, "E")] },
    { number: "3", events: [note("c", 0, 1, "G")] },
  ], 120);
  try {
    assert.equal(context.oscillators.length, 2);
    context.currentTime = 10.2;
    t.mock.timers.tick(200);
    assert.equal(context.oscillators.length, 3);

    // The audio clock keeps running while the main thread is blocked.
    context.currentTime = 11.35;
    t.mock.timers.tick(1150);
    const [, second, third] = context.oscillators;
    assert.equal(third.starts[0], second.stops[0]);
    assert.deepEqual(playback.getActiveEventIds(), ["c"]);
  } finally {
    playback.stop();
  }
});

test("sustains tied notes across measures while advancing their individual highlights", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = new FakeContext();
  const tied = (id: string, tie: SheetPitch["tie"]): SheetEvent => {
    const event = note(id, 0, 1, "C");
    return { ...event, pitches: [{ ...event.pitches[0], tie }] };
  };
  const playback = startScorePlayback(context as unknown as AudioContext, [
    { number: "1", events: [tied("a", "start")] },
    { number: "2", events: [tied("b", "continue")] },
    { number: "3", events: [tied("c", "stop"), { ...tied("other-voice", "stop"), voice: "2" }] },
  ], 60);

  assert.equal(context.oscillators.length, 1);
  assert.equal(context.oscillators[0].stops[0], 13.1);
  context.currentTime = 11.1;
  assert.equal(playback.getMeasureIndex(), 1);
  assert.deepEqual(playback.getActiveEventIds(), ["b"]);
  context.currentTime = 12.05;
  t.mock.timers.tick(2050);
  assert.equal(context.oscillators.length, 2);
  assert.equal(context.oscillators[1].starts[0], 12.1);
  context.currentTime = 12.1;
  assert.deepEqual(playback.getActiveEventIds(), ["c", "other-voice"]);
});

test("displays a measure as its leading grace plays while keeping the principal note on the boundary", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = new FakeContext();
  const playback = startScorePlayback(context as unknown as AudioContext, [
    { number: "1", events: [note("a", 0, 1, "C")] },
    { number: "2", events: [note("grace", 0, 0, "E"), note("b", 0, 1, "F")] },
  ], 60);
  context.currentTime = 10.98;
  t.mock.timers.tick(980);
  assert.equal(playback.getMeasureIndex(), 0);
  context.currentTime = 11.03;
  t.mock.timers.tick(50);
  assert.equal(playback.getMeasureIndex(), 1);
  assert.deepEqual(playback.getActiveEventIds(), ["a", "grace"]);
  assert.equal(context.oscillators[1].stops[0], context.oscillators[2].starts[0]);
  assert.equal(context.oscillators[0].stops[0], context.oscillators[2].starts[0]);
  context.currentTime = 11.1;
  assert.deepEqual(playback.getActiveEventIds(), ["b"]);
});

test("queues voices only near playback, releases ended voices and cancels future scheduling on stop", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = new FakeContext();
  const measures: SheetMeasure[] = Array.from({ length: 600 }, (_, i) => ({
    number: String(i + 1),
    events: [note(String(i), 0, 1, "C")],
  }));
  const playback = startScorePlayback(context as unknown as AudioContext, measures, 60);
  assert.equal(context.oscillators.length, 1);
  context.currentTime = 11.05;
  t.mock.timers.tick(1050);
  assert.equal(context.oscillators.length, 2);
  context.currentTime = 11.11;
  context.oscillators[0].onended?.();
  assert.equal(context.oscillators[0].disconnected, true);
  playback.stop();
  playback.stop();
  assert.equal(context.oscillators[0].stops.length, 1);
  assert.equal(context.oscillators[1].stops.at(-1), -1);
  assert.equal(context.oscillators[1].disconnected, true);
  assert.equal(playback.isFinished(), true);
  assert.deepEqual(playback.getActiveEventIds(), []);
  context.currentTime = 15;
  t.mock.timers.tick(3950);
  assert.equal(context.oscillators.length, 2);
});

test("reports a later audio scheduling failure and stops the playing voices", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = new FakeContext();
  const failure = new Error("Could not create oscillator");
  const createOscillator = context.createOscillator.bind(context);
  context.createOscillator = () => {
    if (context.oscillators.length) throw failure;
    return createOscillator();
  };
  const playback = startScorePlayback(context as unknown as AudioContext, [
    { number: "1", events: [note("a", 0, 1, "C")] },
    { number: "2", events: [note("b", 0, 1, "E")] },
  ], 60);
  assert.equal(playback.getError(), null);
  context.currentTime = 11.05;
  t.mock.timers.tick(1050);
  assert.equal(playback.getError(), failure);
  assert.equal(playback.isFinished(), true);
  assert.equal(context.oscillators[0].disconnected, true);
});

test("tracks eventless scores and rejects excessive simultaneous voices before creating nodes", () => {
  const context = new FakeContext();
  const playback = startScorePlayback(context as unknown as AudioContext, [
    { number: "1", events: [], playbackBeats: 1 },
    { number: "2", events: [], playbackBeats: 1 },
  ], 60);
  context.currentTime = 11.1;
  assert.equal(playback.getMeasureIndex(), 1);
  assert.equal(playback.isFinished(), false);
  context.currentTime = 12.1;
  assert.equal(playback.isFinished(), true);
  const empty = startScorePlayback(context as unknown as AudioContext, [], 60);
  assert.equal(empty.getMeasureIndex(), -1);
  assert.equal(empty.isFinished(), true);

  const events = Array.from({ length: 513 }, (_, i) => note(String(i), 0, 1, "C"));
  assert.throws(() => startScorePlayback(context as unknown as AudioContext, [{ number: "1", events }], 60), RangeError);
  assert.equal(context.oscillators.length, 0);
});
