# 02 – Visit Analytics Frontend Implementation Plan

> **Kế hoạch triển khai Frontend chi tiết cho Module Thống kê Lượt truy cập (Visit Analytics)**  
> Dành cho AI / Frontend Engineer đọc và triển khai độc lập mà không cần hỏi lại.  
> Đối chiếu với đặc tả tại [`docs/features/10-visit-analytics.md`](../features/10-visit-analytics.md).

---

## 1. Kiến trúc Tổng quan Frontend

Hệ thống theo dõi và hiển thị thống kê phía Frontend bao gồm 4 khối chính:
1. **Device Identity Layer (`frontend/proxy.ts`)**: Quản lý cookie định danh thiết bị ẩn danh `ts_did` cho mọi người dùng truy cập.
2. **Client Tracker Component (`components/analytics/VisitTracker.tsx`)**: Lắng nghe sự kiện chuyển trang của Next.js SPA và gửi tín hiệu beacon ngầm.
3. **BFF Tracking Route (`app/api/track/route.ts`)**: Tiếp nhận tín hiệu từ trình duyệt, lọc bot, đính kèm IP/Device ID và chuyển tiếp an toàn tới Backend Spring Boot.
4. **Admin Analytics Dashboard (`app/admin/analytics/`)**: Server Component bảo mật hiển thị báo cáo, thẻ tổng hợp, biểu đồ cột SVG tự vẽ và bảng số liệu.

```mermaid
sequenceDiagram
    autonumber
    actor User as Trình duyệt (Browser)
    participant Proxy as Next.js proxy.ts
    participant Tracker as VisitTracker Component
    participant Route as Next.js Route /api/track
    participant BE as Spring Boot /api/internal/analytics

    User->>Proxy: Truy cập trang web
    Proxy->>Proxy: Kiểm tra cookie ts_did (chưa có -> sinh UUID v4)
    Proxy-->>User: Set-Cookie: ts_did=<uuid> (HttpOnly, 1 năm)
    User->>Tracker: Mount hoặc chuyển trang (usePathname)
    Tracker->>Tracker: Bỏ qua nếu bot / DNT / prerender
    Tracker-)Route: navigator.sendBeacon('/api/track', {path})
    Route->>Route: Lọc bot User-Agent
    Route->>BE: POST /api/internal/analytics/page-views (X-Internal-Secret, X-Client-IP, X-Device-Id)
    BE-->>Route: 204 No Content
    Route-->>User: 204 No Content
```

---

## 2. Device Identity & Proxy Configuration (`proxy.ts`)

> [!IMPORTANT]
> **Next.js 16 Conventions**: Next.js 16 hỗ trợ tệp proxy điều hướng `proxy.ts` (thay thế hoặc chạy song song với `middleware.ts`). Tệp này đặt tại thư mục gốc của frontend: `frontend/proxy.ts`.

### 2.0 Module dùng chung `frontend/lib/device.ts`

Tên cookie và hàm kiểm UUID dùng chung cho `proxy.ts`, `api-client.ts` (chuyển tiếp `X-Device-Id`). Không import `"server-only"` vì `proxy.ts` không chạy trong môi trường React Server. **Không import hằng số từ `@/proxy`** vào code ứng dụng.

```typescript
// Dùng chung cho proxy.ts (cấp cookie) và phía server (chuyển tiếp X-Device-Id sang backend).
// Không import "server-only": proxy.ts không chạy trong môi trường React Server.

export const DEVICE_COOKIE_NAME = "ts_did";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cookie do trình duyệt giữ nên có thể bị sửa; backend cũng chỉ chấp nhận UUID. */
export function isValidDeviceId(value: string | undefined): value is string {
  return !!value && UUID_PATTERN.test(value);
}
```

### 2.1 Cấu hình `frontend/proxy.ts`

> Cookie bị sửa thành giá trị không phải UUID cũng được cấp lại. Backend bỏ qua device id sai định dạng, nên nếu giữ cookie hỏng thì thiết bị đó mất hẳn chiều "device" trong rate limit và thống kê.

Tạo file: `frontend/proxy.ts`

```typescript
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
```

---

## 3. Client Tracking Component (`VisitTracker.tsx`)

Tạo file: `frontend/components/analytics/VisitTracker.tsx`

```tsx
"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export default function VisitTracker() {
  const pathname = usePathname();
  const lastTrackedPathRef = useRef<string | null>(null);

  useEffect(() => {
    // 1. Kiểm tra môi trường browser
    if (typeof window === "undefined" || typeof navigator === "undefined") {
      return;
    }

    // 2. Bỏ qua nếu là trình duyệt tự động (Headless / Puppeteer / Playwright)
    if (navigator.webdriver) {
      return;
    }

    // 3. Bỏ qua nếu trang đang ở chế độ Prerender ngầm
    if (document.visibilityState === "prerender") {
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
      // Yên lặng bỏ qua lỗi tracking, tuyệt đối không ảnh hưởng tới người dùng
    });
  }, [pathname]);

  return null;
}
```

### 3.1 Mount vào Root Layout

Cập nhật `frontend/app/layout.tsx`:
```tsx
import VisitTracker from "@/components/analytics/VisitTracker";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className="...">
      <body>
        <AuthProvider>{children}</AuthProvider>
        <VisitTracker />
        <Toaster />
      </body>
    </html>
  );
}
```

---

## 4. BFF Route Handler (`app/api/track/route.ts`)

Tạo file: `frontend/app/api/track/route.ts`

> [!IMPORTANT]
> Ba điểm bắt buộc của route này:
> 1. **Chỉ nhận request cùng nguồn** (`Sec-Fetch-Site: same-origin`, hoặc `Origin` trùng `Host`). `sendBeacon` gửi `text/plain` nên không có preflight CORS: thiếu bước này, bất kỳ website nào cũng có thể dùng trình duyệt của khách để bắn page view giả.
> 2. **Chuyển tiếp `User-Agent` của trình duyệt**. Backend dùng `IP|User-Agent` làm danh tính khi không có cookie. Nếu không chuyển tiếp, UA nhận được là của Node và mọi khách không có cookie sau cùng một IP bị gộp làm một.
> 3. **Không tự đọc IP/cookie.** `apiFetch` đã tự gắn `X-Internal-Secret`, `X-Client-IP` (từ `x-real-ip` do Nginx ghi đè) và `X-Device-Id`.

```typescript
import { NextRequest, NextResponse } from "next/server";
import { apiFetch } from "@/lib/api-client";

// Regex nhận diện bot và web crawlers phổ biến
const BOT_UA_REGEX =
  /(googlebot|bingbot|baiduspider|yandexbot|duckduckbot|slurp|facebookexternalhit|twitterbot|linkedinbot|embedly|quora link preview|pinterest|slackbot|vkshare|w3c_validator|curl|python-requests|wget|postman)/i;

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

    const body = await request.json().catch(() => null);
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
```

---

## 5. Admin Dashboard UI (`/admin/analytics`)

### 5.1 Cấu trúc Thư mục

```
frontend/app/admin/analytics/
├── page.tsx                    # Server Component: Kiểm tra quyền & Fetch dữ liệu
├── loading.tsx                 # Loading Skeleton UI
├── components/
│   ├── DateRangeFilter.tsx     # Client Component chọn khoảng ngày 7d/30d/90d
│   ├── StatCards.tsx           # Thẻ tổng hợp 3 chỉ số chính
│   ├── VisitChart.tsx          # Biểu đồ cột SVG responsive tự vẽ (Zero library)
│   ├── DailyStatsTable.tsx     # Bảng chi tiết từng ngày
│   └── TopPagesTable.tsx       # Bảng top 10 trang kèm thanh progress %
```

### 5.2 Server Component (`app/admin/analytics/page.tsx`)

> [!IMPORTANT]
> Bản đã triển khai khác code mẫu bên dưới ở 4 điểm. Xem file thật.
> 1. **Ngày tính theo `Asia/Ho_Chi_Minh`** (`Intl.DateTimeFormat("en-CA", { timeZone })`), khớp `ANALYTICS_ZONE` của backend.
>    `toISOString()` cho ngày UTC, nên từ 0h–7h sáng giờ Việt Nam sẽ lấy nhầm "hôm qua" làm `to` và mất số liệu hôm nay.
> 2. **`from`/`to` từ URL chỉ nhận dạng `YYYY-MM-DD` hợp lệ** và được ghép bằng `URLSearchParams`.
> 3. **Lỗi 401 hiển thị "Phiên đăng nhập đã hết hạn".** Access token sống 15 phút và frontend **chưa có cơ chế refresh token**, nên sau 15 phút kể từ lúc đăng nhập, trang này sẽ báo hết phiên cho tới khi đăng nhập lại.
> 4. **Chỉ dùng token màu có trong `app/globals.css`:** `background`, `foreground`, `primary`, `muted`, `card`, `border`, `accent`. Màu lỗi dùng `red-*` như form auth.
>    Các class `destructive`, `secondary` không tồn tại trong theme nên render không màu.

```tsx
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { apiFetch } from "@/lib/api-client";
import type { VisitStatsResponse, TopPagesResponse } from "@/types/analytics";
import DateRangeFilter from "./components/DateRangeFilter";
import StatCards from "./components/StatCards";
import VisitChart from "./components/VisitChart";
import DailyStatsTable from "./components/DailyStatsTable";
import TopPagesTable from "./components/TopPagesTable";

interface PageProps {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}

export default async function AdminAnalyticsPage({ searchParams }: PageProps) {
  // 1. Kiểm tra quyền Admin: Không phải ADMIN -> Trả 404 để giấu sự tồn tại của trang
  const session = await getSession();
  if (session?.user?.role !== "ADMIN") {
    notFound();
  }

  const { range = "30d", from, to } = await searchParams;

  // 2. Tính toán ngày mặc định nếu không truyền from/to
  const today = new Date();
  let toDateStr = to || today.toISOString().split("T")[0];
  let fromDateStr = from;

  if (!fromDateStr) {
    const daysBack = range === "7d" ? 7 : range === "90d" ? 90 : 30;
    const fromDate = new Date();
    fromDate.setDate(today.getDate() - (daysBack - 1));
    fromDateStr = fromDate.toISOString().split("T")[0];
  }

  // 3. Fetch dữ liệu song song từ Backend
  const queryParams = `from=${fromDateStr}&to=${toDateStr}`;
  const authHeader = { Authorization: `Bearer ${session.accessToken}` };

  let statsData: VisitStatsResponse | null = null;
  let topPagesData: TopPagesResponse | null = null;
  let fetchError: string | null = null;

  try {
    const [statsRes, topPagesRes] = await Promise.all([
      apiFetch<VisitStatsResponse>(`/api/admin/analytics/visits?${queryParams}`, {
        headers: authHeader,
      }),
      apiFetch<TopPagesResponse>(`/api/admin/analytics/top-pages?${queryParams}&limit=10`, {
        headers: authHeader,
      }),
    ]);
    statsData = statsRes;
    topPagesData = topPagesRes;
  } catch (err) {
    fetchError = "Không thể tải dữ liệu thống kê từ máy chủ. Vui lòng thử lại sau.";
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl space-y-8">
      {/* Header & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Thống kê Truy cập</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Theo dõi lưu lượng truy cập và hành vi người dùng theo thời gian thực.
          </p>
        </div>
        <DateRangeFilter currentRange={range} />
      </div>

      {fetchError && (
        <div className="p-4 rounded-xl border border-red-500/40 bg-red-500/10 text-red-400 text-sm">
          {fetchError}
        </div>
      )}

      {statsData && (
        <>
          {/* Thẻ tổng hợp */}
          <StatCards totals={statsData.totals} />

          {/* Biểu đồ xu hướng SVG */}
          <div className="p-6 rounded-2xl border border-border bg-card shadow-xs">
            <h2 className="text-lg font-semibold mb-4">Lưu lượng Truy cập theo Ngày</h2>
            <VisitChart days={statsData.days} />
          </div>

          {/* Hai bảng chi tiết: Chi tiết ngày & Top trang */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 p-6 rounded-2xl border border-border bg-card shadow-xs">
              <h2 className="text-lg font-semibold mb-4">Bảng Số liệu Chi tiết</h2>
              <DailyStatsTable days={statsData.days} />
            </div>
            <div className="p-6 rounded-2xl border border-border bg-card shadow-xs">
              <h2 className="text-lg font-semibold mb-4">Top 10 Trang Xem Nhiều Nhất</h2>
              {topPagesData && <TopPagesTable pages={topPagesData.pages} />}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
```

### 5.3 Biểu đồ Cột SVG Thuần (`VisitChart.tsx`)

Xây dựng biểu đồ SVG trực quan không cần cài thêm thư viện (Zero Dependencies):

```tsx
"use client";

import { useMemo, useState } from "react";
import type { DailyStatItem } from "@/types/analytics";

interface VisitChartProps {
  days: DailyStatItem[];
}

export default function VisitChart({ days }: VisitChartProps) {
  const [hoveredDay, setHoveredDay] = useState<DailyStatItem | null>(null);

  // Tính giá trị cực đại để scale chiều cao cột
  const maxViews = useMemo(() => {
    const max = Math.max(...days.map((d) => d.pageViews), 10);
    return Math.ceil(max * 1.15); // Cộng thêm 15% khoảng trống phía trên
  }, [days]);

  if (days.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-sm text-muted-foreground">
        Chưa có dữ liệu trong khoảng thời gian này
      </div>
    );
  }

  const chartHeight = 220;
  const barGap = 6;

  return (
    <div className="space-y-4">
      {/* Tooltip khi hover */}
      <div className="h-8 flex items-center text-xs">
        {hoveredDay ? (
          <div className="flex items-center gap-4 px-3 py-1.5 rounded-lg bg-muted text-foreground border border-border">
            <span className="font-medium">{hoveredDay.date}</span>
            <span className="text-primary font-semibold">
              Page Views: {hoveredDay.pageViews.toLocaleString()}
            </span>
            <span className="text-muted-foreground">
              Unique Visitors: {hoveredDay.uniqueVisitors.toLocaleString()}
            </span>
          </div>
        ) : (
          <span className="text-muted-foreground">Rê chuột vào cột để xem chi tiết</span>
        )}
      </div>

      {/* SVG Container */}
      <div className="w-full overflow-x-auto pb-2">
        <div className="min-w-[600px] h-[240px]">
          <svg className="w-full h-full overflow-visible" viewBox={`0 0 ${days.length * 36} ${chartHeight + 30}`}>
            {/* Grid line 50% & 100% */}
            <line x1="0" y1="0" x2="100%" y2="0" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="4" />
            <line
              x1="0"
              y1={chartHeight / 2}
              x2="100%"
              y2={chartHeight / 2}
              stroke="currentColor"
              strokeOpacity="0.1"
              strokeDasharray="4"
            />
            <line x1="0" y1={chartHeight} x2="100%" y2={chartHeight} stroke="currentColor" strokeOpacity="0.2" />

            {/* Các cột dữ liệu */}
            {days.map((d, index) => {
              const x = index * 36 + 6;
              const barWidth = 24;
              const barHeight = (d.pageViews / maxViews) * chartHeight;
              const y = chartHeight - barHeight;

              // Format ngày ngắn cho nhãn (VD: 24/10)
              const dateLabel = d.date.split("-").slice(1).reverse().join("/");

              return (
                <g
                  key={d.date}
                  className="cursor-pointer transition-opacity hover:opacity-80"
                  onMouseEnter={() => setHoveredDay(d)}
                  onMouseLeave={() => setHoveredDay(null)}
                >
                  {/* Cột Page View */}
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={Math.max(barHeight, 2)}
                    rx="4"
                    className="fill-primary/90 transition-all duration-300"
                  />
                  {/* Nhãn ngày dưới trục X (hiển thị so le nếu quá dày) */}
                  {(days.length <= 14 || index % Math.ceil(days.length / 10) === 0) && (
                    <text
                      x={x + barWidth / 2}
                      y={chartHeight + 20}
                      textAnchor="middle"
                      className="text-[10px] fill-muted-foreground"
                    >
                      {dateLabel}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}
```

---

## 6. TypeScript Types (`frontend/types/analytics.ts`)

Tạo file: `frontend/types/analytics.ts`

```typescript
export interface DailyStatItem {
  date: string; // YYYY-MM-DD
  pageViews: number;
  uniqueVisitors: number;
}

export interface VisitTotals {
  totalPageViews: number;
  totalUniqueVisitors: number;
  averageViewsPerDay: number;
}

export interface VisitStatsResponse {
  from: string;
  to: string;
  zone: string;
  totals: VisitTotals;
  days: DailyStatItem[];
}

export interface TopPageItem {
  path: string;
  pageViews: number;
  percentage: number;
}

export interface TopPagesResponse {
  pages: TopPageItem[];
}
```

---

## 7. Step-by-Step Implementation Checklist

| Module | File | Logic cốt lõi / Edge case cần bẫy |
|---|---|---|
| `proxy` | `frontend/proxy.ts` | Gán cookie `ts_did` (UUID v4, httpOnly, 1 năm), matcher loại trừ file tĩnh và prerender. |
| `types` | `frontend/types/analytics.ts` | Khai báo các interface `VisitStatsResponse`, `TopPagesResponse`, `DailyStatItem`. |
| `tracker` | `frontend/components/analytics/VisitTracker.tsx` | Lắng nghe `usePathname`, kiểm tra DNT, webdriver, gửi `sendBeacon` / `keepalive`. |
| `layout` | `frontend/app/layout.tsx` | Mount component `<VisitTracker />`. |
| `route` | `frontend/app/api/track/route.ts` | Lọc bot regex, chuẩn hóa path, đọc cookie `ts_did` & IP, gọi BE, luôn trả 204. |
| `admin` | `frontend/app/admin/analytics/page.tsx` | Server Component, chặn user thường (`notFound()`), fetch dữ liệu song song. |
| `admin` | `frontend/app/admin/analytics/loading.tsx` | Skeleton loading UI cho trải nghiệm mượt mà. |
| `admin` | `frontend/app/admin/analytics/components/*` | Bộ lọc khoảng ngày, thẻ tổng số, biểu đồ SVG thuần, bảng chi tiết & top trang. |

- [ ] Tạo file `frontend/proxy.ts` và kiểm tra hoạt động gán cookie.
- [ ] Tạo file `frontend/types/analytics.ts`.
- [ ] Tạo component `frontend/components/analytics/VisitTracker.tsx` và mount vào `app/layout.tsx`.
- [ ] Viết Route Handler `frontend/app/api/track/route.ts`.
- [ ] Xây dựng trang Admin Dashboard tại `frontend/app/admin/analytics/` cùng các components con.
- [ ] Kiểm tra hiển thị giao diện ở các kích thước màn hình (Mobile, Tablet, Desktop).

---

## 8. Definition of Done (DoD)

- [ ] `cd frontend && npx tsc --noEmit`: Không có lỗi compile TypeScript.
- [ ] `npm run lint`: Vượt qua mọi quy chuẩn ESLint.
- [ ] `npm run build`: Tạo bản build production thành công.
- [ ] Thử nghiệm thực tế:
  1. Mở trang chủ `/`: Trình duyệt nhận được cookie `ts_did`.
  2. Kiểm tra tab Network: Thấy request `POST /api/track` trả về status 204.
  3. Đăng nhập bằng tài khoản role `USER`: Mở `/admin/analytics` nhận trang 404.
  4. Đăng nhập bằng tài khoản role `ADMIN`: Mở `/admin/analytics` hiển thị đầy đủ biểu đồ và số liệu.
