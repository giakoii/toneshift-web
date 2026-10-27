"use client";

import { useRouter, useSearchParams } from "next/navigation";

interface DateRangeFilterProps {
  currentRange: string;
}

export default function DateRangeFilter({ currentRange }: DateRangeFilterProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const handleRangeChange = (range: string) => {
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
    <div className="inline-flex rounded-xl bg-muted p-1 border border-border">
      {options.map((opt) => (
        <button
          key={opt.value}
          onClick={() => handleRangeChange(opt.value)}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all ${
            currentRange === opt.value
              ? "bg-background text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
