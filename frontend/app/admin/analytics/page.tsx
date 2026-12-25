import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { apiFetch, ApiError } from "@/lib/api-client";
import type { VisitStatsResponse, TopPagesResponse } from "@/types/analytics";
import DateRangeFilter from "./components/DateRangeFilter";
import StatCards from "./components/StatCards";
import VisitChart from "./components/VisitChart";
import DailyStatsTable from "./components/DailyStatsTable";
import TopPagesTable from "./components/TopPagesTable";

// Phải khớp ANALYTICS_ZONE của backend
const ANALYTICS_ZONE = "Asia/Ho_Chi_Minh";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDate(value: string | undefined): value is string {
  return !!value && ISO_DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function todayInZone(): string {
  // en-CA định dạng ngày là YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: ANALYTICS_ZONE }).format(new Date());
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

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

  // 2. Tính khoảng ngày theo múi giờ chốt số liệu của backend (ANALYTICS_ZONE).
  // Không dùng toISOString(): đó là ngày UTC, từ 0h–7h sáng giờ Việt Nam sẽ ra "hôm qua" và mất số liệu hôm nay.
  const toDateStr = isIsoDate(to) ? to : todayInZone();
  let fromDateStr = isIsoDate(from) ? from : undefined;
  if (!fromDateStr) {
    const daysBack = range === "7d" ? 7 : range === "90d" ? 90 : 30;
    fromDateStr = addDays(toDateStr, -(daysBack - 1));
  }

  // 3. Fetch dữ liệu song song từ Backend
  const queryParams = new URLSearchParams({ from: fromDateStr, to: toDateStr }).toString();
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
  } catch (e) {
    // Access token chỉ sống 15 phút và app chưa có cơ chế refresh, nên 401 ở đây gần như luôn là hết phiên.
    fetchError =
      e instanceof ApiError && e.status === 401
        ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để xem thống kê."
        : "Không thể tải dữ liệu thống kê từ máy chủ. Vui lòng thử lại sau.";
  }

  return (
    <div className="container mx-auto px-4 py-10 max-w-7xl space-y-8">
      {/* Header & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Thống kê Truy cập</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Theo dõi lưu lượng truy cập và hành vi người dùng theo thời gian thực.
          </p>
        </div>
        <DateRangeFilter currentRange={range} />
      </div>

      {fetchError && (
        <div role="alert" className="p-4 rounded-lg border border-red-700/30 bg-red-50 text-red-800 text-sm dark:border-red-300/30 dark:bg-red-950/40 dark:text-red-200">
          {fetchError}
        </div>
      )}

      {statsData && (
        <>
          {/* Thẻ tổng hợp */}
          <StatCards totals={statsData.totals} />

          {/* Biểu đồ xu hướng SVG */}
          <div className="p-6 rounded-xl border border-border bg-card shadow-sm">
            <h2 className="font-display text-lg font-semibold mb-4">Lưu lượng Truy cập theo Ngày</h2>
            <VisitChart days={statsData.days} />
          </div>

          {/* Hai bảng chi tiết: Chi tiết ngày & Top trang */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 p-6 rounded-xl border border-border bg-card shadow-sm">
              <h2 className="font-display text-lg font-semibold mb-4">Bảng Số liệu Chi tiết</h2>
              <DailyStatsTable days={statsData.days} />
            </div>
            <div className="p-6 rounded-xl border border-border bg-card shadow-sm">
              <h2 className="font-display text-lg font-semibold mb-4">Top 10 Trang Xem Nhiều Nhất</h2>
              {topPagesData && <TopPagesTable pages={topPagesData.pages} />}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
