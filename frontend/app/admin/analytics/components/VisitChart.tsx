"use client";

import { useMemo, useState } from "react";
import type { DailyStatItem } from "@/types/analytics";

interface VisitChartProps {
  days: DailyStatItem[];
}

export default function VisitChart({ days }: VisitChartProps) {
  const [hoveredDay, setHoveredDay] = useState<DailyStatItem | null>(null);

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
  const colWidth = 36;
  const barWidth = 22;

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
          <span className="text-muted-foreground">Rê chuột vào cột để xem chi tiết theo ngày</span>
        )}
      </div>

      {/* SVG Container */}
      <div className="w-full overflow-x-auto pb-2">
        <div className="min-w-[600px] h-[260px]">
          <svg
            className="w-full h-full overflow-visible"
            viewBox={`0 0 ${days.length * colWidth} ${chartHeight + 40}`}
          >
            {/* Grid line 50% & 100% */}
            <line
              x1="0"
              y1="0"
              x2="100%"
              y2="0"
              stroke="currentColor"
              strokeOpacity="0.1"
              strokeDasharray="4"
            />
            <line
              x1="0"
              y1={chartHeight / 2}
              x2="100%"
              y2={chartHeight / 2}
              stroke="currentColor"
              strokeOpacity="0.1"
              strokeDasharray="4"
            />
            <line
              x1="0"
              y1={chartHeight}
              x2="100%"
              y2={chartHeight}
              stroke="currentColor"
              strokeOpacity="0.2"
            />

            {/* Các cột dữ liệu */}
            {days.map((d, index) => {
              const x = index * colWidth + (colWidth - barWidth) / 2;
              const barHeight = maxViews > 0 ? (d.pageViews / maxViews) * chartHeight : 0;
              const y = chartHeight - barHeight;

              const dateLabel = d.date.split("-").slice(1).reverse().join("/");
              const isSelected = hoveredDay?.date === d.date;

              return (
                <g
                  key={d.date}
                  className="cursor-pointer transition-opacity"
                  onMouseEnter={() => setHoveredDay(d)}
                  onMouseLeave={() => setHoveredDay(null)}
                >
                  {/* Cột Page View */}
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={Math.max(barHeight, 3)}
                    rx="4"
                    className={`transition-all duration-200 ${
                      isSelected ? "fill-primary" : "fill-primary/80 hover:fill-primary"
                    }`}
                  />
                  {/* Nhãn ngày dưới trục X (hiển thị so le nếu danh sách dài) */}
                  {(days.length <= 15 || index % Math.ceil(days.length / 10) === 0) && (
                    <text
                      x={x + barWidth / 2}
                      y={chartHeight + 20}
                      textAnchor="middle"
                      className="text-[10px] fill-muted-foreground font-mono"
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
