"use client";

import { formatKeyLabel } from "@/lib/key-spelling";
import { useConverterStore } from "@/store/converterStore";

export default function SourceKeyControls() {
  const autoSource = useConverterStore((s) => s.autoSource);
  const setAutoSource = useConverterStore((s) => s.setAutoSource);
  const fromKey = useConverterStore((s) => s.fromKey);
  const fromMode = useConverterStore((s) => s.fromMode);
  const setFromMode = useConverterStore((s) => s.setFromMode);
  const detection = useConverterStore((s) => s.detection);
  const applySuggestion = useConverterStore((s) => s.applySourceSuggestion);

  const applied = autoSource && Boolean(detection?.autoTonic);
  const candidates = !applied || !fromMode ? detection?.candidates.slice(0, 2) ?? [] : [];
  const status = applied
    ? `${detection?.source === "metadata" ? "Tone khai báo" : "Đã nhận diện"}: ${formatKeyLabel(fromKey, fromMode)}.${fromMode ? "" : " Chưa rõ trưởng hay thứ."}`
    : detection && !detection.autoTonic && autoSource
      ? candidates.length
        ? "Chưa chắc tone gốc. Bạn có thể chọn một gợi ý."
        : "Chưa đủ dữ liệu để nhận diện tone gốc."
      : "";

  return (
    <div className="mb-6 space-y-2 text-center text-sm">
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
        <label className="inline-flex min-h-9 cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={autoSource}
            onChange={(event) => setAutoSource(event.target.checked)}
            className="size-4 accent-primary"
          />
          Tự nhận diện tone gốc
        </label>
        <label className="inline-flex items-center gap-2">
          <span className="text-muted-foreground">Giọng gốc</span>
          <select
            value={fromMode ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              setFromMode(value === "major" || value === "minor" ? value : null);
            }}
            className="min-h-9 rounded-lg border border-border bg-card px-2 text-foreground"
          >
            <option value="">Chưa rõ</option>
            <option value="major">Trưởng</option>
            <option value="minor">Thứ</option>
          </select>
        </label>
      </div>
      {status && <p role="status" className="text-muted-foreground">{status}</p>}
      {candidates.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2" aria-label="Gợi ý tone gốc">
          {candidates.map(({ tonic, mode }) => (
            <button
              key={`${tonic}-${mode}`}
              type="button"
              className="min-h-9 rounded-lg border border-border bg-card px-3 text-primary hover:bg-card/80"
              onClick={() => applySuggestion(tonic, mode)}
            >
              Dùng {formatKeyLabel(tonic, mode)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
