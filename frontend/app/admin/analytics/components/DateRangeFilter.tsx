"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";

// Phải khớp MAX_DAYS của AnalyticsQueryService (tính cả hai đầu)
const MAX_DAYS = 366;

interface DateRangeFilterProps {
  currentRange: string;
}

export default function DateRangeFilter({ currentRange }: DateRangeFilterProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const isCustom = Boolean(from || to);
  const [error, setError] = useState<string | null>(null);

  const handleCustomSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const start = String(data.get("from"));
    const end = String(data.get("to"));
    const days = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
    if (!(days >= 1)) {
      setError("Ngày bắt đầu không được sau ngày kết thúc.");
      return;
    }
    if (days > MAX_DAYS) {
      setError(`Khoảng thời gian tối đa là ${MAX_DAYS} ngày.`);
      return;
    }
    setError(null);
    router.push(`/admin/analytics?${new URLSearchParams({ from: start, to: end })}`);
  };

  const handleRangeChange = (range: string) => {
    setError(null);
    const params = new URLSearchParams(searchParams.toString());
    params.set("range", range);
    params.delete("from");
    params.delete("to");
    router.push(`/admin/analytics?${params.toString()}`);
  };

  const options = [
    { label: "7 ngày qua", value: "7d" },
    { label: "30 ngày qua", value: "30d" },
    { label: "90 ngày qua", value: "90d" },
  ];

  return (
    <div className="flex flex-col items-start sm:items-end gap-2">
      <div className="inline-flex rounded-lg bg-muted p-1 border border-border">
        {options.map((opt) => (
          <button
            key={opt.value}
            onClick={() => handleRangeChange(opt.value)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all ${
              !isCustom && currentRange === opt.value
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* key: nạp lại giá trị ô nhập khi URL đổi (chọn preset, nút Back) */}
      <form key={`${from}_${to}`} onSubmit={handleCustomSubmit} className="flex flex-wrap items-end gap-2 text-xs">
        {[
          { name: "from", label: "Từ ngày", value: from },
          { name: "to", label: "Đến ngày", value: to },
        ].map((field) => (
          <label key={field.name} className="flex flex-col gap-1 text-muted-foreground">
            {field.label}
            <input
              type="date"
              name={field.name}
              defaultValue={field.value}
              required
              className="h-9 rounded-lg border border-border bg-card px-2 text-foreground"
            />
          </label>
        ))}
        <button type="submit" className="h-9 rounded-lg border border-border bg-card px-3.5 font-medium hover:bg-muted">
          Xem
        </button>
      </form>
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}
