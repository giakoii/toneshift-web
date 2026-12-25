import assert, { ok } from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { fetchSharedTitle } from "@/lib/shared-meta";

const code = "0123456789abcdef0123456789abcdef";
const config = { projectId: "demo-project", apiKey: "demo-key" };
const reply = (body: unknown, status = 200) => (async () => Response.json(body, { status })) as typeof fetch;

test("reads only the title of the shared link", async () => {
  let requested = "";
  const title = await fetchSharedTitle(code, config, (async (url: string) => {
    requested = url;
    return Response.json({ fields: { title: { stringValue: "  Bèo dạt mây trôi  " } } });
  }) as typeof fetch);
  assert.equal(title, "Bèo dạt mây trôi");
  const url = new URL(requested);
  assert.equal(url.pathname, `/v1/projects/demo-project/databases/(default)/documents/sharedLinks/${code}`);
  assert.equal(url.searchParams.get("mask.fieldPaths"), "title");
});

test("does not call Firestore for a malformed code or missing config", async () => {
  const fail = (async () => assert.fail("must not fetch")) as typeof fetch;
  assert.equal(await fetchSharedTitle("../profiles/x", config, fail), null);
  assert.equal(await fetchSharedTitle(code.toUpperCase(), config, fail), null);
  assert.equal(await fetchSharedTitle(code, {}, fail), null);
});

test("falls back to null when the title cannot be read", async () => {
  assert.equal(await fetchSharedTitle(code, config, reply({}, 404)), null);
  assert.equal(await fetchSharedTitle(code, config, reply({ fields: {} })), null);
  assert.equal(await fetchSharedTitle(code, config, reply({ fields: { title: { stringValue: " " } } })), null);
  const timeout = (async () => { throw new DOMException("timeout", "TimeoutError"); }) as typeof fetch;
  assert.equal(await fetchSharedTitle(code, config, timeout), null);
});

test("renders metadata up front for Zalo and every bot Next already covers", async () => {
  const { HTML_LIMITED_BOT_UA_RE } = createRequire(import.meta.url)("next/dist/shared/lib/router/utils/html-bots.js");
  const { default: config } = await import("@/next.config");
  const bots = config.htmlLimitedBots!;
  for (const bot of HTML_LIMITED_BOT_UA_RE.source.split("|")) ok(bots.source.includes(bot), bot);
  ok(bots.test("Zalo iOS/1.0"));
});
