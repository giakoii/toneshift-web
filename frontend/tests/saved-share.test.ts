import { equal } from "node:assert/strict";
import { test } from "node:test";
import { reusableShare } from "@/components/converter/savedShare";

const last = { key: "draft", uid: "u", songId: "s" };

test("reuses an earlier save only while that song still exists", async () => {
  equal(await reusableShare(last, "draft", "u", async () => ({})), last);
  equal(await reusableShare(last, "draft", "u", async () => null), null);
  equal(await reusableShare(last, "changed", "u", async () => ({})), null);
  equal(await reusableShare(last, "draft", "someone else", async () => ({})), null);
  equal(await reusableShare(last, "draft", "u", async () => { throw new Error("offline"); }), last);
});
