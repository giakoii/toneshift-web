// Dùng chung cho proxy.ts (cấp cookie) và phía server (chuyển tiếp X-Device-Id sang backend).
// Không import "server-only": proxy.ts không chạy trong môi trường React Server.

export const DEVICE_COOKIE_NAME = "ts_did";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cookie do trình duyệt giữ nên có thể bị sửa; backend cũng chỉ chấp nhận UUID. */
export function isValidDeviceId(value: string | undefined): value is string {
  return !!value && UUID_PATTERN.test(value);
}
