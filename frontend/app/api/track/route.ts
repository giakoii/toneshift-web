import { NextRequest, NextResponse } from "next/server";
import { apiFetch } from "@/lib/api-client";
import { clientIp, createRateLimiter, readLimitedBody } from "@/lib/request-guard";

// Regex nhận diện bot và web crawlers phổ biến
const BOT_UA_REGEX =
  /(googlebot|bingbot|baiduspider|yandexbot|duckduckbot|slurp|facebookexternalhit|twitterbot|linkedinbot|embedly|quora link preview|pinterest|slackbot|vkshare|w3c_validator|curl|python-requests|wget|postman)/i;

// A page view is just {"path": "..."}. The limit is per server instance (in memory).
const MAX_BODY_BYTES = 2048;
const takeView = createRateLimiter(60, 60_000);

const NO_CONTENT = () => new NextResponse(null, { status: 204 });

/**
 * Chỉ nhận beacon gửi từ chính trang ToneShift.
 * sendBeacon gửi body text/plain nên không cần preflight CORS: thiếu bước này, bất kỳ website nào
 * cũng có thể khiến trình duyệt của khách bắn hàng loạt page view giả vào đây.
 */
function isSameOrigin(request: NextRequest): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") return false;

  const origin = request.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host === request.headers.get("host");
    } catch {
      return false;
    }
  }
  return true;
}

export async function POST(request: NextRequest) {
  try {
    if (!isSameOrigin(request)) {
      return NO_CONTENT();
    }

    const userAgent = request.headers.get("user-agent") || "";
    if (BOT_UA_REGEX.test(userAgent)) {
      return NO_CONTENT();
    }

    if (takeView(clientIp(request.headers))) return NO_CONTENT();
    if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return NO_CONTENT();
    // Content-Length can be absent or wrong, so the read itself is bounded too.
    const body = JSON.parse(new TextDecoder().decode(await readLimitedBody(request.body, MAX_BODY_BYTES)));
    if (!body || typeof body.path !== "string") {
      return NO_CONTENT();
    }

    // Backend chuẩn hoá lại path (PathNormalizer); ở đây chỉ cắt bớt để không chuyển tiếp chuỗi khổng lồ.
    const path = body.path.split("?")[0].split("#")[0].trim().slice(0, 200);

    // apiFetch tự gắn X-Internal-Secret, X-Client-IP và X-Device-Id từ request hiện tại.
    // User-Agent phải chuyển tiếp tay: fetch phía Node gửi UA của chính nó, trong khi backend dùng
    // "IP|User-Agent" làm danh tính khách khi trình duyệt chặn cookie.
    await apiFetch("/api/internal/analytics/page-views", {
      method: "POST",
      body: JSON.stringify({ path }),
      headers: userAgent ? { "User-Agent": userAgent } : undefined,
    });
  } catch {
    // Tracking không bao giờ được làm phiền người dùng
  }

  return NO_CONTENT();
}
