import type { DailyStatItem } from "@/types/analytics";

interface DailyStatsTableProps {
  days: DailyStatItem[];
}

export default function DailyStatsTable({ days }: DailyStatsTableProps) {
  // Hiển thị ngày mới nhất lên đầu
  const sortedDays = [...days].reverse();

  if (sortedDays.length === 0) {
    return <div className="text-sm text-muted-foreground py-4">Chưa có dữ liệu thống kê.</div>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground font-medium">
            <th className="pb-3 font-semibold">Ngày</th>
            <th className="pb-3 text-right font-semibold">Lượt xem (Views)</th>
            <th className="pb-3 text-right font-semibold">Khách duy nhất (Uniques)</th>
            <th className="pb-3 text-right font-semibold">Views / Visitor</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {sortedDays.map((d) => {
            const ratio =
              d.uniqueVisitors > 0
                ? (d.pageViews / d.uniqueVisitors).toFixed(1)
                : "-";

            return (
              <tr key={d.date} className="hover:bg-muted/30 transition-colors">
                <td className="py-3 font-mono text-xs">{d.date}</td>
                <td className="py-3 text-right font-medium">
                  {d.pageViews.toLocaleString("vi-VN")}
                </td>
                <td className="py-3 text-right text-muted-foreground">
                  {d.uniqueVisitors.toLocaleString("vi-VN")}
                </td>
                <td className="py-3 text-right font-mono text-xs text-muted-foreground">
                  {ratio}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
