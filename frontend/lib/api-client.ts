// Server-only: không import file này vào Client Component
import "server-only";
import { headers as getNextHeaders, cookies as getNextCookies } from "next/headers";
import type { ApiErrorBody, FieldErrorItem } from "@/types/auth";
import { getServerEnv } from "@/lib/env";
import { DEVICE_COOKIE_NAME, isValidDeviceId } from "@/lib/device";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fieldErrors: FieldErrorItem[] = [],
    public readonly retryAfterSeconds?: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { API_BASE_URL: baseUrl, INTERNAL_API_SECRET: internalSecret } = getServerEnv();
  const url = `${baseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;

  const headers = new Headers(init?.headers);
  const isGetWithoutBody = (!init?.method || init.method.toUpperCase() === "GET") && !init?.body;
  if (!headers.has("Content-Type") && !isGetWithoutBody) {
    headers.set("Content-Type", "application/json");
  }

  // Luôn gắn X-Internal-Secret từ server Next sang Spring Boot
  headers.set("X-Internal-Secret", internalSecret);

  // Tự động chuyển tiếp Client IP và Device ID nếu đang trong ngữ cảnh request
  try {
    const nextHeaders = await getNextHeaders();
    if (!headers.has("X-Client-IP")) {
      const clientIp =
        nextHeaders.get("x-real-ip") ||
        nextHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
      if (clientIp) {
        headers.set("X-Client-IP", clientIp);
      }
    }
  } catch {
    // Gọi ngoài ngữ cảnh request (ví dụ build-time hoặc cron)
  }

  try {
    const nextCookies = await getNextCookies();
    if (!headers.has("X-Device-Id")) {
      const did = nextCookies.get(DEVICE_COOKIE_NAME)?.value;
      if (isValidDeviceId(did)) {
        headers.set("X-Device-Id", did);
      }
    }
  } catch {
    // Gọi ngoài ngữ cảnh request
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Không thể kết nối máy chủ, vui lòng thử lại");
  }

  if (res.status === 204) {
    return undefined as unknown as T;
  }

  let body: Partial<ApiErrorBody> | null = null;
  try {
    body = await res.json();
  } catch {
    // Không parse được JSON
  }

  if (!res.ok) {
    const retryAfterHeader = res.headers.get("Retry-After");
    const retryAfterSeconds = retryAfterHeader ? parseInt(retryAfterHeader, 10) : undefined;

    throw new ApiError(
      res.status,
      body?.code ?? "UNKNOWN_ERROR",
      body?.message ?? "Đã xảy ra lỗi không xác định",
      body?.errors ?? [],
      retryAfterSeconds
    );
  }

  return body as T;
}
