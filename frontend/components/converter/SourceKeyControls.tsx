"use client";

import { formatKeyLabel } from "@/lib/key-spelling";
import { useConverterDraft } from "./ConverterDraftProvider";
import { paperActionClass } from "./workbenchStyles";

export default function SourceKeyControls() {
  const autoSource = useConverterDraft((s) => s.autoSource);
  const setAutoSource = useConverterDraft((s) => s.setAutoSource);
  const fromKey = useConverterDraft((s) => s.fromKey);
  const fromMode = useConverterDraft((s) => s.fromMode);
  const setFromMode = useConverterDraft((s) => s.setFromMode);
  const detection = useConverterDraft((s) => s.detection);
  const applySuggestion = useConverterDraft((s) => s.applySourceSuggestion);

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
    <div className="flex flex-col gap-1 text-xs leading-5 lg:text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={autoSource}
            onChange={(event) => setAutoSource(event.target.checked)}
            className="size-4 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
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
            className="min-h-11 cursor-pointer rounded-lg border border-border bg-background px-2 text-foreground focus-visible:outline-2 focus-visible:outline-primary lg:bg-card"
          >
            <option value="">Chưa rõ</option>
            <option value="major">Trưởng</option>
            <option value="minor">Thứ</option>
          </select>
        </label>
      </div>
      <p role="status" className="text-muted-foreground empty:hidden">{status}</p>
      {candidates.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Gợi ý tone gốc">
          {candidates.map(({ tonic, mode }) => (
            <button
              key={`${tonic}-${mode}`}
              type="button"
              className={paperActionClass}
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
