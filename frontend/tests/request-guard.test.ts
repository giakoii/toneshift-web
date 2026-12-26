import assert from "node:assert/strict";
import { createCipheriv, randomBytes } from "node:crypto";
import test from "node:test";
import { BodyTooLarge, clientIp, createRateLimiter, isSameOrigin, readLimitedBody } from "@/lib/request-guard";
import { openToken, sealToken } from "@/lib/session-token";

test("same origin needs positive proof", () => {
  const check = (headers: Record<string, string>) =>
    isSameOrigin(new Request("http://localhost/api", { headers: { host: "localhost", ...headers } }));
  assert.equal(check({ origin: "http://localhost" }), true);
  assert.equal(check({ "sec-fetch-site": "same-origin" }), true);
  assert.equal(check({}), false);
  assert.equal(check({ "sec-fetch-site": "none" }), false);
  assert.equal(check({ origin: "null" }), false);
  assert.equal(check({ origin: "http://elsewhere.invalid" }), false);
  assert.equal(check({ origin: "http://localhost", "sec-fetch-site": "cross-site" }), false);
});

test("rate limits are per key, reset after the window and stay bounded", () => {
  const take = createRateLimiter(2, 1000, 2);
  assert.equal(take("a", 0), 0);
  assert.equal(take("a", 0), 0);
  assert.equal(take("a", 0), 1);
  assert.equal(take("b", 0), 0);
  assert.equal(take("a", 1000), 0);
  take("c", 1000);
  take("d", 1000);
  assert.equal(take("c", 1000), 0);
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" })), "1.2.3.4");
  assert.equal(clientIp(new Headers({ "x-real-ip": "9.9.9.9", "x-forwarded-for": "1.2.3.4" })), "9.9.9.9");
  assert.equal(clientIp(new Headers()), "unknown");
});

test("IPv6 clients are limited per /64", () => {
  const key = (ip: string) => clientIp(new Headers({ "x-real-ip": ip }));
  assert.equal(key("2001:db8:1:2:3:4:5:6"), "2001:db8:1:2::/64");
  assert.equal(key("2001:0DB8:0001:0002::9"), "2001:db8:1:2::/64");
  assert.equal(key("2001:db8::1"), "2001:db8:0:0::/64");
  assert.notEqual(key("2001:db8:1:3::1"), key("2001:db8:1:2::1"));
  assert.equal(key("::ffff:203.0.113.7"), "203.0.113.7");
  assert.equal(key("not:an:address"), "not:an:address");
});

test("bodies are cut off at the limit", async () => {
  const body = (size: number) => new Response(new Uint8Array(size)).body;
  assert.equal((await readLimitedBody(body(8), 8)).byteLength, 8);
  await assert.rejects(readLimitedBody(body(9), 8), BodyTooLarge);
});

test("session tokens expire on the server and need a full authentication tag", () => {
  const key = randomBytes(32);
  const token = sealToken({ user: "a" }, key, 60, 0);
  assert.deepEqual(openToken(token, key, 59_999), { user: "a" });
  assert.equal(openToken(token, key, 60_000), null);
  assert.equal(openToken(token, randomBytes(32), 0), null);

  const [iv, tag, data] = token.split(".");
  const short = Buffer.from(tag, "base64url").subarray(0, 4).toString("base64url");
  assert.equal(openToken([iv, short, data].join("."), key, 0), null);

  // A cookie from before the expiry field was added.
  const oldIv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, oldIv);
  const encrypted = Buffer.concat([cipher.update('{"user":"a"}'), cipher.final()]);
  const legacy = [oldIv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
  assert.equal(openToken(legacy, key, 0), null);
});
