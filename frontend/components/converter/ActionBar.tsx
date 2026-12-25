"use client";

import { AnimatePresence } from "framer-motion";
import { Check, Copy, Download, Eye, Printer } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import PerformanceMode from "@/components/performance/PerformanceMode";
import PrintDocument from "@/components/print/PrintDocument";
import { formatKeyLabel } from "@/lib/key-spelling";
import { filterTokensByView, type ViewMode } from "@/lib/token-lines";
import { useConverterDraft } from "./ConverterDraftProvider";
import { directiveTitle } from "./converterHistory";
import SyntaxHighlighter from "./SyntaxHighlighter";
import {
  paneClass,
  paneHeaderClass,
  paneHeadingClass,
  paperActionClass,
  primaryActionClass,
} from "./workbenchStyles";

const VIEW_OPTIONS: [ViewMode, string][] = [
  ["both", "Cả hai"],
  ["chords", "Hợp âm"],
  ["lyrics", "Lời"],
];

interface ActionBarProps {
  status: string;
  title?: string;
  shareAction?: ReactNode;
}

export default function ActionBar({ status, title, shareAction }: ActionBarProps) {
  const outputText = useConverterDraft((s) => s.outputText);
  const outputTokens = useConverterDraft((s) => s.outputTokens);
  const fromMode = useConverterDraft((s) => s.fromMode);
  const toKey = useConverterDraft((s) => s.toKey);
  const [view, setView] = useState<ViewMode>("both");
  const shownTokens = useMemo(() => filterTokensByView(outputTokens, view), [outputTokens, view]);
  const shownText = useMemo(() => shownTokens.map((token) => token.value).join(""), [shownTokens]);
  const [performing, setPerforming] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; action: "copy" | "download" | "error"; output: string } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toneLabel = formatKeyLabel(toKey, fromMode);
  const closePerformance = useCallback(() => setPerforming(false), []);

  function showFeedback(action: "copy" | "download" | "error", text: string) {
    if (timerRef.current) clearTimeout(timerRef.current);
    setFeedback({ action, text, output: shownText });
    timerRef.current = setTimeout(() => setFeedback(null), 2200);
  }

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(shownText);
      showFeedback("copy", "Đã sao chép hợp âm mới");
    } catch {
      showFeedback("error", "Không thể sao chép. Hãy chọn và sao chép thủ công.");
    }
  }

  function handleDownload() {
    const blob = new Blob([shownText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "toneshift-output.txt";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showFeedback("download", "Đã lưu bản chép (.txt)");
  }

  const currentFeedback = feedback?.output === shownText ? feedback : null;
  const copied = currentFeedback?.action === "copy";
  const CopyIcon = copied ? Check : Copy;

  return (
    <article
      id="result-section"
      aria-labelledby="result-title"
      tabIndex={-1}
      className={`${paneClass} scroll-mt-4`}
    >
      <header className={paneHeaderClass}>
        <div className="flex min-w-0 items-center gap-2">
          <h2 id="result-title" className={paneHeadingClass}>Kết quả</h2>
          <span className="min-w-0 rounded-sm bg-accent px-1.5 py-0.5 font-mono text-xs leading-5 font-bold text-primary lg:py-1 lg:text-[13px] lg:font-normal">
            {toneLabel}
          </span>
        </div>
        <button
          id="action-download"
          type="button"
          disabled={!shownText}
          onClick={handleDownload}
          className={`${paperActionClass} shrink-0`}
        >
          <Download aria-hidden="true" className="size-[18px]" />
          Tải xuống
        </button>
      </header>

      <div role="group" aria-label="Nội dung hiển thị" className="flex gap-1">
        {VIEW_OPTIONS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => setView(value)}
            className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary aria-pressed:border-primary aria-pressed:text-primary"
          >
            {label}
          </button>
        ))}
      </div>

      <div className="relative min-h-[220px] flex-1 rounded-lg border border-border bg-background lg:min-h-[380px]">
        <div
          aria-label="Nội dung đã chuyển tone"
          role="region"
          tabIndex={shownText ? 0 : undefined}
          className="max-h-[min(55vh,32rem)] overflow-auto rounded-lg p-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary lg:absolute lg:inset-0 lg:max-h-none lg:p-4"
        >
          <SyntaxHighlighter tokens={shownTokens} />
        </div>
      </div>

      <footer className="flex flex-col gap-2 border-t border-border pt-2 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
        <p
          role="status"
          className={`text-[13px] leading-5 ${currentFeedback?.action === "error" ? "text-primary" : "text-muted-foreground"}`}
        >
          {currentFeedback?.text ?? status}
        </p>
        <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-wrap">
          <button
            id="action-copy"
            type="button"
            disabled={!shownText}
            onClick={handleCopy}
            className={paperActionClass}
          >
            <CopyIcon aria-hidden="true" className="size-[18px] shrink-0" />
            Sao chép
          </button>
          <button
            id="action-print"
            type="button"
            disabled={!shownText}
            onClick={() => window.print()}
            className={paperActionClass}
          >
            <Printer aria-hidden="true" className="size-[18px] shrink-0" />
            In / PDF
          </button>
          {shareAction}
          <button
            id="action-perform"
            type="button"
            disabled={!outputText}
            onClick={() => setPerforming(true)}
            className={primaryActionClass}
          >
            <Eye aria-hidden="true" className="size-[18px] shrink-0" />
            Biểu diễn
          </button>
        </div>
      </footer>

      <PrintDocument
        title={title ?? directiveTitle(outputText)}
        toneLabel={toneLabel}
        tokens={shownTokens}
      />

      <AnimatePresence>
        {performing && (
          <PerformanceMode
            title="Bản cảm âm của bạn"
            tokens={outputTokens}
            toneLabel={toneLabel}
            onClose={closePerformance}
          />
        )}
      </AnimatePresence>
    </article>
  );
}
