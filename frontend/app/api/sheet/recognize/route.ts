import { matchesScanContent, MAX_SCAN_BYTES, readScanMeter, readScanMeterScope, readScanTitle, SCAN_METER_HEADER, SCAN_METER_SCOPE_HEADER, SCAN_TITLE_HEADER, type ScanContentType } from "@/lib/sheet/files";
import { BodyTooLarge, clientIp, createRateLimiter, isSameOrigin, readLimitedBody } from "@/lib/request-guard";

export const runtime = "nodejs";
export const maxDuration = 110;

const RESPONSE_TYPES = new Set([
  "application/vnd.recordare.musicxml+xml",
  "application/vnd.recordare.musicxml",
]);
const SCAN_TYPES = new Set<ScanContentType>(["application/pdf", "image/png", "image/jpeg"]);
const WORKER_ERRORS: Record<number, string> = {
  400: "Tệp rỗng hoặc không hợp lệ.",
  413: "Tệp vượt quá giới hạn 4 MiB.",
  415: "Nội dung tệp không khớp định dạng PDF, PNG hoặc JPEG.",
  422: "Không tìm được bản nhạc có thể đọc. Hãy thử trang rõ hơn hoặc nhập MusicXML.",
  503: "Máy nhận dạng đang bận. Hãy thử lại sau.",
  504: "Nhận dạng quá thời gian. Hãy thử với một tệp có ít trang hơn.",
};

// Recognition is expensive and anonymous. Both limits are per server instance (in memory):
// they cap one process, nginx and the worker's own queue remain the outer limits.
const takeRecognition = createRateLimiter(6, 60_000);
const MAX_CONCURRENT = 4;
let active = 0;

function errorResponse(status: number, error: string): Response {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

function mediaType(header: string | null): string {
  return header?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
}

export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return errorResponse(403, "Hãy nhận dạng bản nhạc từ trang ToneShift.");

  const type = mediaType(request.headers.get("content-type")) as ScanContentType;
  if (!SCAN_TYPES.has(type)) return errorResponse(415, "Hãy chọn tệp PDF, PNG hoặc JPEG.");
  if (Number(request.headers.get("content-length")) > MAX_SCAN_BYTES) {
    return errorResponse(413, WORKER_ERRORS[413]);
  }

  const retryAfter = takeRecognition(clientIp(request.headers));
  if (retryAfter) {
    const response = errorResponse(429, "Bạn đã gửi quá nhiều lượt nhận dạng. Hãy thử lại sau ít phút.");
    response.headers.set("Retry-After", String(retryAfter));
    return response;
  }

  const workerUrl = process.env.OMR_WORKER_URL;
  const token = process.env.OMR_WORKER_TOKEN;
  if (!workerUrl || !token) {
    return errorResponse(503, "Nhận dạng ảnh/PDF chưa được bật. Bạn vẫn có thể nhập MusicXML.");
  }

  if (active >= MAX_CONCURRENT) return errorResponse(503, WORKER_ERRORS[503]);
  active += 1;
  try {
    return await recognize(request, type, workerUrl, token);
  } finally {
    active -= 1;
  }
}

async function recognize(request: Request, type: ScanContentType, workerUrl: string, token: string): Promise<Response> {
  let input: ArrayBuffer;
  try {
    input = await readLimitedBody(request.body, MAX_SCAN_BYTES);
  } catch (error) {
    return error instanceof BodyTooLarge
      ? errorResponse(413, WORKER_ERRORS[413])
      : errorResponse(400, "Không thể đọc tệp tải lên.");
  }
  if (!input.byteLength) return errorResponse(400, WORKER_ERRORS[400]);
  if (!matchesScanContent(input, type)) return errorResponse(415, WORKER_ERRORS[415]);

  const timeout = AbortSignal.timeout(100_000);
  try {
    const upstream = await fetch(new URL("/recognize", workerUrl), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": type },
      body: input,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.any([timeout, request.signal]),
    });
    const resultType = mediaType(upstream.headers.get("content-type"));
    if (!upstream.ok || !RESPONSE_TYPES.has(resultType)) {
      await upstream.body?.cancel().catch(() => {});
      if (Object.hasOwn(WORKER_ERRORS, upstream.status)) {
        return errorResponse(upstream.status, WORKER_ERRORS[upstream.status]);
      }
      return errorResponse(502, "Không thể nhận kết quả từ máy nhận dạng. Hãy thử lại sau.");
    }
    if (Number(upstream.headers.get("content-length")) > MAX_SCAN_BYTES) {
      await upstream.body?.cancel().catch(() => {});
      throw new BodyTooLarge();
    }

    const result = await readLimitedBody(upstream.body, MAX_SCAN_BYTES);
    if (!result.byteLength) return errorResponse(422, WORKER_ERRORS[422]);
    const title = readScanTitle(upstream.headers.get(SCAN_TITLE_HEADER));
    const meter = readScanMeter(upstream.headers.get(SCAN_METER_HEADER));
    const meterScope = readScanMeterScope(upstream.headers.get(SCAN_METER_SCOPE_HEADER));
    return new Response(result, {
      headers: {
        "Content-Type": resultType,
        "Cache-Control": "no-store",
        ...(title && { [SCAN_TITLE_HEADER]: encodeURIComponent(title) }),
        ...(meter && {
          [SCAN_METER_HEADER]: String(meter.beats) + "/" + String(meter.beatType),
          ...(meterScope && { [SCAN_METER_SCOPE_HEADER]: meterScope }),
        }),
      },
    });
  } catch (error) {
    if (timeout.aborted) return errorResponse(504, WORKER_ERRORS[504]);
    if (error instanceof BodyTooLarge) {
      return errorResponse(422, "Kết quả nhận dạng quá lớn. Hãy chia bản nhạc thành tệp nhỏ hơn.");
    }
    return errorResponse(502, "Máy nhận dạng chưa phản hồi. Hãy thử lại sau.");
  }
}
