import { Eye, Users, TrendingUp } from "lucide-react";
import type { VisitTotals } from "@/types/analytics";

interface StatCardsProps {
  totals: VisitTotals;
}

export default function StatCards({ totals }: StatCardsProps) {
  const cards = [
    {
      title: "Tổng Lượt xem Trang (Page Views)",
      value: totals.totalPageViews.toLocaleString("vi-VN"),
      description: "Tổng số lần xem trang trong khoảng thời gian",
      icon: Eye,
      iconColor: "text-blue-500",
      bgColor: "bg-blue-500/10",
    },
    {
      title: "Tổng Khách duy nhất (Unique Visitors)",
      value: totals.totalUniqueVisitors.toLocaleString("vi-VN"),
      description: "Tổng lượt khách theo từng ngày cộng lại",
      icon: Users,
      iconColor: "text-emerald-500",
      bgColor: "bg-emerald-500/10",
    },
    {
      title: "Trung bình Lượt xem / Ngày",
      value: totals.averageViewsPerDay.toLocaleString("vi-VN"),
      description: "Tốc độ tương tác trung bình mỗi ngày",
      icon: TrendingUp,
      iconColor: "text-amber-500",
      bgColor: "bg-amber-500/10",
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <div
            key={c.title}
            className="p-6 rounded-2xl border border-border bg-card shadow-xs flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-muted-foreground">{c.title}</span>
              <div className={`p-2 rounded-xl ${c.bgColor} ${c.iconColor}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-4">
              <div className="text-3xl font-bold tracking-tight">{c.value}</div>
              <p className="text-xs text-muted-foreground mt-1">{c.description}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
