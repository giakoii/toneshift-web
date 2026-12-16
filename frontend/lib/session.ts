import { cookies } from "next/headers";
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import type { AuthResponse, UserResponse } from "@/types/auth";
import { getServerEnv } from "@/lib/env";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // khuyến nghị cho GCM

export interface SessionPayload {
  user: UserResponse;
  accessToken: string;
  accessTokenExpiresAt: number; // epoch ms
  refreshToken: string;
}

function getSessionKey(): Buffer {
  // Không bao giờ fallback sang một khoá cố định: ai biết khoá đó có thể tự ký cookie session,
  // kể cả gán role ADMIN. env.ts chỉ bỏ qua secret thiếu ở dev/build, nên phải chặn lại ở đây.
  const { SESSION_SECRET: secret } = getServerEnv();
  if (!secret) {
    throw new Error("Thiếu biến môi trường SESSION_SECRET");
  }
  return Buffer.from(secret, "base64");
}

function encryptSession(payload: SessionPayload): string {
  const key = getSessionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // base64url từng phần, nối bằng dấu chấm — giống cấu trúc JWT cho dễ debug bằng mắt
  return [iv, authTag, encrypted].map((b) => b.toString("base64url")).join(".");
}

function decryptSession(token: string): SessionPayload | null {
  try {
    const [ivB64, tagB64, dataB64] = token.split(".");
    if (!ivB64 || !tagB64 || !dataB64) return null;
    const key = getSessionKey();
    const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivB64, "base64url"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64url")),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString("utf8")) as SessionPayload;
  } catch {
    return null;
  }
}

const COOKIE_NAME = "ts_session";
const COOKIE_MAX_AGE = 30 * 24 * 60 * 60; // 30 ngày (bằng refresh token)

export async function createSession(auth: AuthResponse): Promise<void> {
  const cookieStore = await cookies();
  const payload: SessionPayload = {
    user: auth.user,
    accessToken: auth.accessToken,
    accessTokenExpiresAt: Date.now() + auth.expiresIn * 1000,
    refreshToken: auth.refreshToken,
  };
  const token = encryptSession(payload);
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
}

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return decryptSession(token);
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}
