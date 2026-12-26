import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import { POST } from "@/app/api/sheet/recognize/route";
import { MAX_SCAN_BYTES, readScanMeter, readScanTitle, SCAN_METER_HEADER, SCAN_METER_SCOPE_HEADER, SCAN_TITLE_HEADER } from "@/lib/sheet/files";

const pdf = new TextEncoder().encode("%PDF-1.7 fixture");
let client = 0;
const request = (body: BodyInit, headers: Record<string, string> = {}) => new Request("http://localhost/api/sheet/recognize", {
  method: "POST",
  // A new address each time, so the per-client rate limit does not interfere.
  headers: { "Content-Type": "application/pdf", Origin: "http://localhost", "X-Real-IP": String(++client), ...headers },
  body,
});

test("forwards safe binary uploads with server credentials and returns bounded MusicXML", async () => {
  const originalUrl = process.env.OMR_WORKER_URL;
  const originalToken = process.env.OMR_WORKER_TOKEN;
  const expectedResult = "<score-partwise/>";
  let workerStatus = 200;
  let workerType = "application/vnd.recordare.musicxml+xml; charset=utf-8";
  let workerTitle = encodeURIComponent("Thuyền Hoa");
  let workerMeter = "2/4";
  let workerBytes: string | Buffer = expectedResult;
  const received: { url: string | undefined; token: string | undefined; data: Buffer }[] = [];

  const server = createServer(async (incoming, outgoing) => {
    const chunks = [];
    for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
    received.push({ url: incoming.url, token: incoming.headers.authorization, data: Buffer.concat(chunks) });
    outgoing.writeHead(workerStatus, {
      "Content-Type": workerType,
      ...(workerTitle && { [SCAN_TITLE_HEADER]: workerTitle }),
      ...(workerMeter && { [SCAN_METER_HEADER]: workerMeter, [SCAN_METER_SCOPE_HEADER]: "page1" }),
    }).end(workerBytes);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    delete process.env.OMR_WORKER_URL;
    delete process.env.OMR_WORKER_TOKEN;
    assert.equal((await POST(request(pdf))).status, 503);

    const address = server.address();
    assert.ok(address && typeof address === "object");
    process.env.OMR_WORKER_URL = "http://127.0.0.1:" + address.port;
    process.env.OMR_WORKER_TOKEN = "fixture-token";

    assert.equal((await POST(request(pdf, { Origin: "https://elsewhere.invalid" }))).status, 403);
    assert.equal((await POST(request(pdf, { Origin: "" }))).status, 403);
    assert.equal((await POST(request(pdf, { "Content-Type": "text/plain" }))).status, 415);
    assert.equal((await POST(request("not a PDF"))).status, 415);
    assert.equal((await POST(request(pdf, { "Content-Length": String(MAX_SCAN_BYTES + 1) }))).status, 413);
    assert.equal((await POST(request(new Uint8Array(MAX_SCAN_BYTES + 1)))).status, 413);
    assert.deepEqual(received, []);

    const result = await POST(request(pdf));
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("Content-Type"), "application/vnd.recordare.musicxml+xml");
    assert.equal(result.headers.get("Cache-Control"), "no-store");
    assert.equal(readScanTitle(result.headers.get(SCAN_TITLE_HEADER)), "Thuyền Hoa");
    assert.deepEqual(readScanMeter(result.headers.get(SCAN_METER_HEADER)), { beats: 2, beatType: 4 });
    assert.equal(result.headers.get(SCAN_METER_SCOPE_HEADER), "page1");
    workerMeter = "900/3";
    assert.equal(await result.text(), expectedResult);
    assert.deepEqual(received[0], {
      url: "/recognize", token: "Bearer fixture-token", data: Buffer.from(pdf),
    });

    for (const invalidTitle of ["", "%ZZ", "bad%0Aheader", encodeURIComponent("á".repeat(121))]) {
      workerTitle = invalidTitle;
      const withoutTitle = await POST(request(pdf));
      assert.equal(withoutTitle.status, 200);
      assert.equal(withoutTitle.headers.get(SCAN_TITLE_HEADER), null);
      assert.equal(withoutTitle.headers.get(SCAN_METER_HEADER), null);
      assert.equal(await withoutTitle.text(), expectedResult);
    }

    workerStatus = 422;
    workerType = "text/plain";
    workerBytes = "internal worker detail";
    const invalid = await POST(request(pdf));
    assert.equal(invalid.status, 422);
    assert.doesNotMatch(await invalid.text(), /internal worker detail/);

    workerStatus = 200;
    const unexpectedType = await POST(request(pdf));
    assert.equal(unexpectedType.status, 502);
    await unexpectedType.text();

    workerType = "application/vnd.recordare.musicxml+xml";
    workerBytes = Buffer.alloc(MAX_SCAN_BYTES + 1);
    const oversized = await POST(request(pdf));
    assert.equal(oversized.status, 422);
    await oversized.text();
    workerBytes = expectedResult;
    const limited = () => POST(request(pdf, { "X-Real-IP": "203.0.113.9" }));
    for (let i = 0; i < 6; i += 1) await (await limited()).text();
    const blocked = await limited();
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get("Retry-After")) > 0);
  } finally {
    if (originalUrl === undefined) delete process.env.OMR_WORKER_URL;
    else process.env.OMR_WORKER_URL = originalUrl;
    if (originalToken === undefined) delete process.env.OMR_WORKER_TOKEN;
    else process.env.OMR_WORKER_TOKEN = originalToken;
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
