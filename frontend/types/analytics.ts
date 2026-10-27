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
