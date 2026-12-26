import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // khuyến nghị cho GCM
const TAG_LENGTH = 16; // không cho phép tag bị cắt ngắn

/** Mã hoá payload kèm hạn dùng phía server, không phụ thuộc vào maxAge của cookie. */
export function sealToken(payload: object, key: Buffer, maxAgeSeconds: number, now = Date.now()): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
  const plaintext = Buffer.from(JSON.stringify({ ...payload, expiresAt: now + maxAgeSeconds * 1000 }), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // base64url từng phần, nối bằng dấu chấm — giống cấu trúc JWT cho dễ debug bằng mắt
  return [iv, authTag, encrypted].map((b) => b.toString("base64url")).join(".");
}

/** Trả null khi token sai, bị sửa, hết hạn hoặc không có hạn (cookie cũ). */
export function openToken<T>(token: string, key: Buffer, now = Date.now()): T | null {
  try {
    const [ivB64, tagB64, dataB64] = token.split(".");
    if (!ivB64 || !tagB64 || !dataB64) return null;
    const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivB64, "base64url"), { authTagLength: TAG_LENGTH });
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64url")),
      decipher.final(),
    ]);
    const { expiresAt, ...payload } = JSON.parse(decrypted.toString("utf8"));
    return typeof expiresAt === "number" && expiresAt > now ? (payload as T) : null;
  } catch {
    return null;
  }
}
