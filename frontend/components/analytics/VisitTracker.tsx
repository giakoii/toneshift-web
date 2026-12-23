"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export default function VisitTracker() {
  const pathname = usePathname();
  const lastTrackedPathRef = useRef<string | null>(null);

  useEffect(() => {
    // Unlisted sharing URLs contain a capability that must stay out of analytics.
    if (pathname.startsWith("/s/")) return;

    // 1. Kiểm tra môi trường browser
    if (typeof window === "undefined" || typeof navigator === "undefined") {
      return;
    }

    // 2. Bỏ qua nếu là trình duyệt tự động (Headless / Puppeteer / Playwright)
    if (navigator.webdriver) {
      return;
    }

    // 3. Bỏ qua nếu trang đang ở chế độ Prerender ngầm
    if ((document.visibilityState as string) === "prerender") {
      return;
    }

    // 4. Tuân thủ quyền riêng tư: Kiểm tra cờ Do Not Track (DNT) / Global Privacy Control (GPC)
    const isDntEnabled =
      navigator.doNotTrack === "1" ||
      (window as unknown as { doNotTrack?: string }).doNotTrack === "1" ||
      (navigator as unknown as { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

    if (isDntEnabled) {
      return;
    }

    // 5. Tránh gửi trùng lặp ngay trong cùng 1 lần render
    if (lastTrackedPathRef.current === pathname) {
      return;
    }
    lastTrackedPathRef.current = pathname;

    // 6. Gửi tín hiệu tracking
    const payload = JSON.stringify({ path: pathname });

    // Ưu tiên sử dụng sendBeacon để không chặn luồng chính
    if (typeof navigator.sendBeacon === "function") {
      const beaconSent = navigator.sendBeacon("/api/track", payload);
      if (beaconSent) {
        return;
      }
    }

    // Fallback sang fetch với keepalive: true
    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
      cache: "no-store",
    }).catch(() => {
      // Yên lặng bỏ qua lỗi tracking, không ảnh hưởng tới người dùng
    });
  }, [pathname]);

  return null;
}
