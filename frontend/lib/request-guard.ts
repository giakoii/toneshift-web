/** Guards for public route handlers. Counters live in memory, so every limit is per server instance. */

export class BodyTooLarge extends Error {}

/** The address set by the reverse proxy (nginx, Vercel); requests without one share a bucket. */
export function clientIp(headers: Headers): string {
  const ip = headers.get("x-real-ip") || headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return ip ? rateLimitKey(ip) : "unknown";
}

// A subscriber usually holds a whole IPv6 /64, so those addresses share one limit.
function rateLimitKey(ip: string): string {
  if (!ip.includes(":")) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  try {
    // The URL parser validates the address and lowercases it without leading zeros.
    const [head, tail] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split("::");
    const groups = head ? head.split(":") : [];
    if (tail !== undefined) {
      const rest = tail ? tail.split(":") : [];
      groups.push(...Array<string>(8 - groups.length - rest.length).fill("0"), ...rest);
    }
    return `${groups.slice(0, 4).join(":")}::/64`;
  } catch {
    return ip;
  }
}

/** True only when the browser proves the request came from this site: no proof means no. */
export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (!origin) return site === "same-origin";
  try {
    const url = new URL(origin);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.host === (request.headers.get("host") ?? new URL(request.url).host)
    );
  } catch {
    return false;
  }
}

/**
 * Fixed window counter per key. `take` returns 0 when the call is allowed,
 * otherwise the number of seconds until the window resets.
 */
export function createRateLimiter(limit: number, windowMs: number, maxKeys = 10_000) {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return function take(key: string, now = Date.now()): number {
    let entry = windows.get(key);
    if (!entry || entry.resetAt <= now) {
      windows.delete(key);
      // Insertion order is also reset order, so the first key is the one closest to expiring.
      if (windows.size >= maxKeys) windows.delete(windows.keys().next().value!);
      entry = { count: 0, resetAt: now + windowMs };
      windows.set(key, entry);
    }
    if (entry.count >= limit) return Math.ceil((entry.resetAt - now) / 1000);
    entry.count += 1;
    return 0;
  };
}

export async function readLimitedBody(body: ReadableStream<Uint8Array> | null, maxBytes: number): Promise<ArrayBuffer> {
  if (!body) return new ArrayBuffer(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new BodyTooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let position = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, position);
    position += chunk.byteLength;
  }
  return bytes.buffer;
}
