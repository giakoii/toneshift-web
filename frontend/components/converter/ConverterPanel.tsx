"use client";

import { ArrowDown, ArrowRightLeft, CircleAlert, Music2, Trash2 } from "lucide-react";
import { useRef } from "react";
import { SAMPLE_CHART } from "@/constants/sample-chart";
import { formatKeyLabel } from "@/lib/key-spelling";
import type { LibrarySongTarget } from "@/lib/song-library";
import { MAX_INPUT_LENGTH, useConverterStore } from "@/store/converterStore";
import SaveLibrarySongButton from "@/components/library/SaveLibrarySongButton";
import ActionBar from "./ActionBar";
import { useConverterDraft, useConverterDraftApi } from "./ConverterDraftProvider";
import KeySelector from "./KeySelector";
import RecentHistory from "./RecentHistory";
import ShareSongButton from "./ShareSongButton";
import SourceKeyControls from "./SourceKeyControls";
import {
  paneClass,
  paneHeaderClass,
  paneHeadingClass,
  paperActionClass,
  primaryActionClass,
} from "./workbenchStyles";

interface ConverterPanelProps {
  savedSong?: LibrarySongTarget;
  onSavedSong?: (song: LibrarySongTarget) => void;
}

export default function ConverterPanel({ savedSong, onSavedSong }: ConverterPanelProps) {
  const inputText = useConverterDraft((s) => s.inputText);
  const inputTokens = useConverterDraft((s) => s.inputTokens);
  const setInputText = useConverterDraft((s) => s.setInputText);
  const clearAll = useConverterDraft((s) => s.clearAll);
  const fromKey = useConverterDraft((s) => s.fromKey);
  const fromMode = useConverterDraft((s) => s.fromMode);
  const toKey = useConverterDraft((s) => s.toKey);
  const swapKeys = useConverterDraft((s) => s.swapKeys);
  // Library and setlist drafts use their own store: no history, and sharing lives beside the editor.
  const isMainConverter = useConverterDraftApi() === useConverterStore;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const clearDialogRef = useRef<HTMLDialogElement>(null);
  const focusSampleAfterClear = useRef(false);

  const overLimit = inputText.length > MAX_INPUT_LENGTH;
  const hasInput = Boolean(inputText.trim());
  const hasChords = inputTokens.some((token) => token.type === "note");
  const count = inputText.length.toLocaleString("vi-VN");
  const limit = MAX_INPUT_LENGTH.toLocaleString("vi-VN");

  let resultStatus = "Tự động cập nhật khi đổi tone";
  if (overLimit) {
    resultStatus = "Rút ngắn bản gốc để xem kết quả.";
  } else if (hasInput && !hasChords) {
    resultStatus = "Chưa thấy hợp âm. Kiểm tra cách viết, ví dụ Am, F#m hoặc Sol.";
  } else if (hasInput && fromKey === toKey) {
    resultStatus = "Tone gốc và tone đích giống nhau.";
  }

  function loadSample() {
    setInputText(SAMPLE_CHART);
    inputRef.current?.focus({ preventScroll: true });
  }

  function confirmClear() {
    clearDialogRef.current?.close();
    focusSampleAfterClear.current = true;
    clearAll();
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <section
        aria-labelledby="workbench-title"
        className="grid gap-4 lg:grid-cols-[1fr_424px] lg:items-start lg:gap-6 lg:border-b lg:border-border lg:pb-4"
      >
        <div className="flex min-w-0 items-center justify-between gap-2 lg:block">
          <div className="min-w-0">
            <h1 id="workbench-title" className="font-display text-2xl leading-8 font-bold wrap-anywhere lg:text-[32px] lg:leading-10">
              {savedSong?.title ?? "Đổi tone cảm âm"}
            </h1>
            <p className="mt-1 hidden text-[13px] leading-5 text-muted-foreground lg:block">
              Chọn tone gốc và tone đích để chuyển hợp âm ngay khi chỉnh.
            </p>
            <div className="mt-2">
              <SaveLibrarySongButton canSave={hasInput && !overLimit} target={savedSong} onSaved={onSavedSong} />
            </div>
          </div>
          <a
            href="#result-section"
            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-border bg-muted px-2 text-xs leading-4 font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:hidden"
          >
            Xem kết quả
            <ArrowDown aria-hidden="true" className="size-4" />
          </a>
        </div>

        <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-4 lg:border-0 lg:bg-transparent lg:p-0">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
            <KeySelector variant="from" />
            <button
              type="button"
              id="swap-keys-btn"
              onClick={swapKeys}
              aria-label="Hoán đổi tone gốc và tone đích"
              title="Hoán đổi tone"
              className="inline-grid size-11 place-items-center rounded-lg border border-border bg-background transition-colors hover:border-primary hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:bg-muted"
            >
              <ArrowRightLeft aria-hidden="true" className="size-5" />
            </button>
            <KeySelector variant="to" />
          </div>
          <SourceKeyControls />
        </div>
      </section>

      <section aria-label="Bản gốc và kết quả" className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
        <article className={paneClass} aria-labelledby="input-title">
          <header className={paneHeaderClass}>
            <div className="flex min-w-0 items-center gap-2">
              <h2 id="input-title" className={paneHeadingClass}>Bản gốc</h2>
              <span className="min-w-0 rounded-sm font-mono text-xs leading-5 text-muted-foreground lg:bg-muted lg:px-1.5 lg:py-1 lg:text-[13px]">
                {formatKeyLabel(fromKey, fromMode)}
              </span>
            </div>
            <button
              type="button"
              id="action-clear"
              disabled={!inputText}
              onClick={() => clearDialogRef.current?.showModal()}
              className={`${paperActionClass} shrink-0`}
            >
              <Trash2 aria-hidden="true" className="size-[18px]" />
              Xóa
            </button>
          </header>

          <div className="relative flex min-h-60 flex-1 flex-col lg:min-h-[440px]">
            <label htmlFor="converter-input" className="sr-only">
              Nhập hợp âm và lời bài hát
            </label>
            <textarea
              id="converter-input"
              ref={inputRef}
              aria-invalid={overLimit}
              aria-describedby={overLimit ? "converter-count converter-limit-error" : "converter-count"}
              value={inputText}
              onChange={(event) => setInputText(event.target.value)}
              placeholder="Dán hợp âm và lời bài hát vào đây..."
              spellCheck={false}
              className="peer min-h-60 w-full flex-1 resize-y rounded-lg border border-border bg-background p-2 font-mono text-[13px] leading-5 text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary aria-invalid:border-primary lg:min-h-[440px] lg:resize-none lg:p-4 lg:text-[15px] lg:leading-6"
            />
            {!inputText && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-muted-foreground bg-background p-4 text-center peer-focus:opacity-0 peer-focus:[&>button]:pointer-events-none lg:gap-4 lg:p-6">
                <p className="max-w-xs text-[13px] leading-5 text-muted-foreground lg:text-[15px] lg:leading-6">
                  Khung soạn đang trống.
                  <span className="hidden lg:inline"> Dán hợp âm và lời bài hát hoặc nạp bài mẫu.</span>
                </p>
                <button
                  ref={(button) => {
                    if (!button || !focusSampleAfterClear.current) return;
                    focusSampleAfterClear.current = false;
                    button.focus({ preventScroll: true });
                  }}
                  type="button"
                  id="use-sample-btn"
                  onClick={loadSample}
                  className={`${primaryActionClass} pointer-events-auto`}
                >
                  <Music2 aria-hidden="true" className="size-[18px]" />
                  Dùng ví dụ mẫu
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1 text-xs leading-5 text-muted-foreground">
            <span id="converter-count" className="text-right tabular-nums">
              {count} / {limit} ký tự
            </span>
            {overLimit && (
              <p id="converter-limit-error" role="alert" className="flex items-start gap-2 text-primary">
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                Nội dung vượt giới hạn {limit} ký tự. Hãy rút ngắn để chuyển tone.
              </p>
            )}
          </div>
        </article>

        <ActionBar
          status={resultStatus}
          title={savedSong?.title}
          shareAction={isMainConverter && <ShareSongButton disabled={!hasInput || overLimit} />}
        />
      </section>

      {isMainConverter && <RecentHistory />}

      <dialog
        ref={clearDialogRef}
        aria-labelledby="clear-dialog-title"
        aria-describedby="clear-dialog-description"
        className="fixed inset-0 m-auto w-[min(90vw,26rem)] rounded-xl border border-border bg-card p-6 text-foreground backdrop:bg-scrim/35"
      >
        <h2 id="clear-dialog-title" className="font-display text-2xl">Xóa toàn bộ nội dung?</h2>
        <p id="clear-dialog-description" className="mt-2 text-sm leading-6 text-muted-foreground">
          Bản gốc và kết quả sẽ bị xóa.
        </p>
        <form method="dialog" className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="submit" className={paperActionClass}>Giữ lại</button>
          <button type="button" onClick={confirmClear} className={primaryActionClass}>Xóa tất cả</button>
        </form>
      </dialog>
    </div>
  );
}
