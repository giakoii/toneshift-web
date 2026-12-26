import { cookies } from "next/headers";
import type { AuthResponse, UserResponse } from "@/types/auth";
import { getServerEnv } from "@/lib/env";
import { openToken, sealToken } from "@/lib/session-token";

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
  const token = sealToken(payload, getSessionKey(), COOKIE_MAX_AGE);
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
  try {
    return openToken<SessionPayload>(token, getSessionKey());
  } catch {
    return null;
  }
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}
