import type { TopPageItem } from "@/types/analytics";

interface TopPagesTableProps {
  pages: TopPageItem[];
}

export default function TopPagesTable({ pages }: TopPagesTableProps) {
  if (pages.length === 0) {
    return <div className="text-sm text-muted-foreground py-4">Chưa có dữ liệu trang.</div>;
  }

  return (
    <div className="space-y-4">
      {pages.map((p) => (
        <div key={p.path} className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono text-foreground font-medium truncate max-w-[200px]" title={p.path}>
              {p.path}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">{p.pageViews.toLocaleString("vi-VN")} views</span>
              <span className="font-semibold text-primary">{p.percentage}%</span>
            </div>
          </div>
          <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${Math.min(Math.max(p.percentage, 2), 100)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
