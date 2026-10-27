import "server-only";

interface ServerEnv {
  API_BASE_URL: string;
  SESSION_SECRET: string;
  INTERNAL_API_SECRET: string;
}

function validateEnv(): ServerEnv {
  const isProd = process.env.NODE_ENV === "production";
  // Next.js sets NEXT_PHASE to phase-production-build during `next build`
  const isBuildPhase =
    process.env.NEXT_PHASE === "phase-production-build" ||
    process.env.npm_lifecycle_event === "build";

  // 1. Validate API_BASE_URL
  const apiBaseUrl =
    process.env.API_BASE_URL || (isProd && !isBuildPhase ? "" : "http://localhost:8080");
  if (!apiBaseUrl) {
    throw new Error("[FATAL] Thiếu biến môi trường bắt buộc: API_BASE_URL");
  }

  // 2. Validate SESSION_SECRET (Bắt buộc phải là Base64 giải mã ra đúng 32 bytes)
  const sessionSecret = process.env.SESSION_SECRET || "";
  if (!sessionSecret) {
    if (isProd && !isBuildPhase) {
      throw new Error("[FATAL] Thiếu biến môi trường bắt buộc: SESSION_SECRET");
    }
  } else {
    // Buffer.from(…, "base64") không throw với chuỗi sai định dạng, nó bỏ qua ký tự lạ,
    // nên chỉ cần kiểm độ dài sau giải mã.
    const decoded = Buffer.from(sessionSecret, "base64");
    if (decoded.length !== 32) {
      throw new Error(
        `[FATAL] SESSION_SECRET không hợp lệ: độ dài sau giải mã là ${decoded.length} bytes (yêu cầu base64 của đúng 32 bytes)`
      );
    }
  }

  // 3. Validate INTERNAL_API_SECRET (Tối thiểu 32 ký tự)
  const internalSecret =
    process.env.INTERNAL_API_SECRET ||
    (isProd && !isBuildPhase ? "" : "dev-internal-secret-min-32-chars-long");
  if (!internalSecret) {
    if (isProd && !isBuildPhase) {
      throw new Error("[FATAL] Thiếu biến môi trường bắt buộc: INTERNAL_API_SECRET");
    }
  } else if (internalSecret.length < 32 && !isBuildPhase) {
    throw new Error("[FATAL] INTERNAL_API_SECRET phải có độ dài tối thiểu 32 ký tự");
  }

  return {
    API_BASE_URL: apiBaseUrl,
    SESSION_SECRET: sessionSecret,
    INTERNAL_API_SECRET: internalSecret,
  };
}

export const env = validateEnv();
