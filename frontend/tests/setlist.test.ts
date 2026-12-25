import assert from "node:assert/strict";
import test from "node:test";
import { createCachedLoader, keyOffset, swipeOffset } from "@/components/setlist/player-logic";

test("swipe only counts when mostly horizontal and long enough", () => {
  assert.equal(swipeOffset(-80, 10), 1);
  assert.equal(swipeOffset(80, -10), -1);
  assert.equal(swipeOffset(-47, 0), 0);
  assert.equal(swipeOffset(-60, 50), 0);
  assert.equal(swipeOffset(60, 200), 0);
});

test("arrow keys move between songs but not while typing or with modifiers", () => {
  assert.equal(keyOffset({ key: "ArrowRight" }), 1);
  assert.equal(keyOffset({ key: "ArrowLeft", target: { tagName: "BUTTON" } }), -1);
  assert.equal(keyOffset({ key: "ArrowDown" }), 0);
  for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
    assert.equal(keyOffset({ key: "ArrowRight", target: { tagName } }), 0);
  }
  assert.equal(keyOffset({ key: "ArrowRight", target: { isContentEditable: true } }), 0);
  assert.equal(keyOffset({ key: "ArrowLeft", altKey: true }), 0);
  assert.equal(keyOffset({ key: "ArrowRight", defaultPrevented: true }), 0);
});

test("loader caches results, including a missing song", async () => {
  let calls = 0;
  const load = createCachedLoader(async () => { calls += 1; return null; });
  assert.equal(await load("a"), null);
  assert.equal(await load("a"), null);
  assert.equal(calls, 1);
});

test("loader does not cache a failed lookup", async () => {
  let calls = 0;
  const load = createCachedLoader(async () => {
    calls += 1;
    if (calls === 1) throw new Error("offline");
    return "song";
  });
  await assert.rejects(load("a"), /offline/);
  assert.equal(await load("a"), "song");
  assert.equal(calls, 2);
});
