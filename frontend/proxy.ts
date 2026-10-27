import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { DEVICE_COOKIE_NAME, isValidDeviceId } from "@/lib/device";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export function proxy(request: NextRequest) {
  const response = NextResponse.next();

  // Cấp lại cả khi cookie bị sửa thành giá trị lạ: backend bỏ qua device id không phải UUID,
  // nên giữ nguyên cookie hỏng thì thiết bị này mất hẳn chiều "device" trong rate limit và thống kê.
  if (!isValidDeviceId(request.cookies.get(DEVICE_COOKIE_NAME)?.value)) {
    response.cookies.set({
      name: DEVICE_COOKIE_NAME,
      value: crypto.randomUUID(),
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: ONE_YEAR_SECONDS,
      path: "/",
    });
  }

  return response;
}

// Loại trừ tài nguyên tĩnh để proxy không chạy cho từng file ảnh/CSS/JS
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js)$).*)",
  ],
};
