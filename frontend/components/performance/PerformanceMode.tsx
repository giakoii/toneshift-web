"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { ArrowDown, ArrowUp, Minus, Pause, Play, Plus, X } from "lucide-react";
import { useAutoScroll, SPEED_STEP, MIN_SPEED, MAX_SPEED } from "@/hooks/useAutoScroll";
import { useIsMounted } from "@/hooks/useIsMounted";
import { useWakeLock } from "@/hooks/useWakeLock";
import { splitTokensByLine } from "@/lib/token-lines";
import { isTablatureLine, type Token } from "@/lib/transpose";

const FONT_SIZES = [16, 18, 20, 24, 28, 32, 40];
const DEFAULT_FONT_INDEX = 2;
const FONT_STORAGE_KEY = "toneshift-performance-font";
const CONTROLS_HIDE_DELAY_MS = 2500;

const CONTROL_FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2C14E]";
const TOOLBAR_BUTTON = "inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-[#3A3D35] bg-[#171815] hover:border-[#F2C14E] disabled:opacity-40 " + CONTROL_FOCUS;
const SHORTCUTS = [
  ["Space", "Cuộn"],
  ["↑/↓", "Tốc độ"],
  ["+/−", "Cỡ chữ"],
  ["Esc", "Thoát"],
];

interface PerformanceModeProps {
  title: string;
  tokens: Token[];
  toneLabel?: string;
  onClose: () => void;
}

function readStoredFontIndex(): number {
  try {
    const storedIndex = window.localStorage.getItem(FONT_STORAGE_KEY);
    if (storedIndex !== null) {
      const index = Number(storedIndex);
      if (Number.isInteger(index) && index >= 0 && index < FONT_SIZES.length) return index;
    }
  } catch {
    // Use the default if storage is unavailable.
  }
  return DEFAULT_FONT_INDEX;
}

function StageChart({ tokens: allTokens, scale }: { tokens: Token[]; scale: number }) {
  const lines = useMemo(() => splitTokensByLine(allTokens).map((tokens) => ({
    line: tokens.map((token) => token.value).join(""),
    tokens,
  })), [allTokens]);

  return (
    <div style={{ "--stage-font-scale": scale } as CSSProperties} className="flex flex-col gap-4 md:gap-6">
      {lines.map(({ line, tokens }, index) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={index} className="h-2 md:h-4" aria-hidden="true" />;

        const containsChord = tokens.some((token) => token.type === "note");
        if (!containsChord && /^\[[^[\]]+\]$/.test(trimmed)) {
          return (
            <h3 key={index} className="pt-2 text-xs font-semibold tracking-wider text-[#ABACA6] uppercase md:pt-4 md:text-sm">
              {trimmed}
            </h3>
          );
        }

        const isChordLine = containsChord && tokens.every((token) =>
          token.type === "note" || !/\p{L}/u.test(token.value.replace(/(?:x\s*\d+|\d+\s*x)/gi, "")),
        );
        if (isChordLine) {
          return (
            <pre key={index} className="whitespace-pre-wrap wrap-anywhere font-mono text-[calc(20px*var(--stage-font-scale))] leading-[1.3] font-bold text-[#F2C14E] md:text-[calc(26px*var(--stage-font-scale))] md:leading-[1.23]">
              {line}
            </pre>
          );
        }

        if (isTablatureLine(line)) {
          return (
            <pre key={index} className="whitespace-pre-wrap wrap-anywhere font-mono text-[calc(18px*var(--stage-font-scale))] leading-tight md:text-[calc(24px*var(--stage-font-scale))]">
              {line}
            </pre>
          );
        }

        return (
          <p key={index} className="mb-1 whitespace-pre-wrap wrap-anywhere text-[calc(22px*var(--stage-font-scale))] leading-[1.545] md:mb-2 md:text-[calc(28px*var(--stage-font-scale))] md:leading-[1.57]">
            {tokens.map((token, tokenIndex) => token.type === "note"
              ? <span key={tokenIndex} className="font-mono font-bold text-[#F2C14E]">{token.value}</span>
              : token.value)}
          </p>
        );
      })}
    </div>
  );
}

export default function PerformanceMode({ title, tokens, toneLabel, onClose }: PerformanceModeProps) {
  const mounted = useIsMounted();
  const dialogRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { isPlaying, toggle, speed, setSpeed } = useAutoScroll(scrollRef);
  const [fontIndex, setFontIndex] = useState(readStoredFontIndex);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [wakeLockUnavailable, setWakeLockUnavailable] = useState(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useWakeLock(true, () => setWakeLockUnavailable(true));

  const changeFont = useCallback((delta: number) => {
    setFontIndex((previous) => {
      const next = Math.min(FONT_SIZES.length - 1, Math.max(0, previous + delta));
      try {
        window.localStorage.setItem(FONT_STORAGE_KEY, String(next));
      } catch {
        // The new size still applies for this session.
      }
      return next;
    });
  }, []);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setControlsVisible(false), CONTROLS_HIDE_DELAY_MS);
  }, []);

  function toggleScrolling() {
    toggle();
    revealControls();
  }

  useEffect(() => () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    scrollRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    };
  }, [mounted]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      switch (event.key) {
        case " ":
          if (event.target instanceof HTMLButtonElement && event.target.matches(":focus-visible")) return;
          event.preventDefault();
          toggle();
          break;
        case "ArrowUp":
          event.preventDefault();
          setSpeed((value) => value + SPEED_STEP);
          break;
        case "ArrowDown":
          event.preventDefault();
          setSpeed((value) => value - SPEED_STEP);
          break;
        case "+":
        case "=":
          changeFont(1);
          break;
        case "-":
        case "_":
          changeFont(-1);
          break;
        case "Escape":
          onClose();
          return;
        case "Tab": {
          const buttons = dialogRef.current?.querySelectorAll<HTMLButtonElement>("button:enabled");
          if (!buttons?.length) return;
          const first = buttons[0];
          const last = buttons[buttons.length - 1];
          const active = document.activeElement;
          if (active === scrollRef.current) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
          } else if (event.shiftKey && active === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
          }
          break;
        }
        default:
          return;
      }
      revealControls();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [toggle, setSpeed, changeFont, revealControls, onClose]);

  if (!mounted) return null;

  const currentTone = toneLabel?.split("→").at(-1)?.trim().replace(/^Tone\s*:?\s+/i, "");
  const fontScale = FONT_SIZES[fontIndex] / FONT_SIZES[DEFAULT_FONT_INDEX];
  const chrome = "transition-opacity duration-200 has-[:focus-visible]:opacity-100 motion-reduce:transition-none " +
    (controlsVisible || !isPlaying ? "opacity-100" : "pointer-events-none opacity-0 has-[:focus-visible]:pointer-events-auto");

  return createPortal(
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={"Chế độ biểu diễn: " + title}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] bg-[#171815] font-sans text-[#F7F3E8] [color-scheme:dark]"
      onPointerMove={revealControls}
      onFocus={revealControls}
    >
      <header className={"absolute inset-x-0 top-0 z-10 border-b border-[#3A3D35] bg-[#171815]/95 " + chrome}>
        <div className="mx-auto flex h-16 max-w-[1040px] items-center justify-between gap-2 px-4 md:h-[72px] md:gap-6 md:px-8">
          <div className="flex min-w-0 items-center gap-2 md:gap-4">
            <h2 title={title} className="truncate font-display text-base font-bold md:text-xl">{title}</h2>
            {currentTone && (
              <span className="inline-flex max-w-[45vw] shrink-0 items-center gap-1 rounded-lg border border-[#3A3D35] bg-[#22241F] px-2 py-1 md:max-w-none md:px-4">
                <span className="hidden text-xs text-[#ABACA6] md:inline">Tone:</span>
                <span className="truncate font-mono text-[13px] font-bold text-[#F2C14E] md:text-[15px]" title={currentTone}>
                  {currentTone}
                </span>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Thoát chế độ biểu diễn (Esc)"
            className={"inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-[#3A3D35] bg-[#22241F] px-3 text-sm font-semibold transition-colors hover:border-[#F2C14E] hover:text-[#F2C14E] md:gap-2 md:px-6 " + CONTROL_FOCUS}
          >
            <X aria-hidden="true" className="size-[18px] md:size-5" />
            Thoát
          </button>
        </div>
      </header>

      <div
        ref={scrollRef}
        tabIndex={-1}
        className="h-full overflow-y-auto overscroll-contain outline-none"
        onClick={() => {
          if (window.getSelection()?.type !== "Range") toggleScrolling();
        }}
      >
        <main className="mx-auto min-h-full max-w-[1040px] px-4 pt-[88px] pb-[max(148px,50dvh)] md:px-8 md:pt-[104px] md:pb-[max(136px,50dvh)]">
          <StageChart tokens={tokens} scale={fontScale} />
        </main>
      </div>

      <footer className={"absolute inset-x-0 bottom-0 z-10 border-t border-[#3A3D35] bg-[#22241F] " + chrome}>
        {wakeLockUnavailable && (
          <p role="status" className="mx-auto max-w-[1200px] px-4 pt-2 text-xs leading-4 text-[#ABACA6] md:px-8">
            Thiết bị có thể tự khóa màn hình.
          </p>
        )}
        <div className="mx-auto flex max-w-[1200px] flex-col gap-2 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:flex-row md:items-center md:justify-between md:gap-6 md:px-8 md:pt-4 md:pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-6">
            <div className="flex items-center gap-2 md:gap-6">
              <button
                type="button"
                onClick={toggleScrolling}
                aria-keyshortcuts="Space"
                className={"inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-lg bg-[#F2C14E] px-3 text-sm font-semibold text-[#1A1C18] hover:bg-[#FFD06B] md:gap-2 md:px-6 " + CONTROL_FOCUS}
              >
                {isPlaying ? <Pause aria-hidden="true" className="size-5" /> : <Play aria-hidden="true" className="size-5" />}
                {isPlaying ? "Tạm dừng" : (
                  <>
                    <span className="md:hidden">Cuộn tự động</span>
                    <span className="hidden md:inline">Bắt đầu cuộn</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-1" role="group" aria-label="Tốc độ cuộn">
                <span className="mr-1 hidden text-xs text-[#ABACA6] md:inline">Tốc độ</span>
                <button type="button" onClick={() => setSpeed((value) => value - SPEED_STEP)} disabled={speed <= MIN_SPEED}
                  aria-label="Giảm tốc độ cuộn" aria-keyshortcuts="ArrowDown" className={TOOLBAR_BUTTON}>
                  <Minus aria-hidden="true" className="size-[18px] md:hidden" />
                  <ArrowDown aria-hidden="true" className="hidden size-5 md:block" />
                </button>
                <span className="min-w-10 text-center font-mono text-[13px] tabular-nums md:min-w-[52px] md:text-[15px]" aria-live="polite">
                  {Number.isInteger(speed) ? speed.toFixed(1) : speed}x
                </span>
                <button type="button" onClick={() => setSpeed((value) => value + SPEED_STEP)} disabled={speed >= MAX_SPEED}
                  aria-label="Tăng tốc độ cuộn" aria-keyshortcuts="ArrowUp" className={TOOLBAR_BUTTON}>
                  <Plus aria-hidden="true" className="size-[18px] md:hidden" />
                  <ArrowUp aria-hidden="true" className="hidden size-5 md:block" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 md:gap-1" role="group" aria-label="Cỡ chữ sân khấu">
              <span className="text-xs whitespace-nowrap text-[#ABACA6] md:mr-1">
                Cỡ chữ<span className="md:hidden"> sân khấu</span>
              </span>
              <div className="flex items-center gap-2 font-mono text-[13px] md:gap-1 md:text-[15px]">
                <button type="button" onClick={() => changeFont(-1)} disabled={fontIndex === 0}
                  aria-label="Thu nhỏ cỡ chữ" className={TOOLBAR_BUTTON}>
                  A−
                </button>
                <button type="button" onClick={() => changeFont(1)} disabled={fontIndex === FONT_SIZES.length - 1}
                  aria-label="Phóng to cỡ chữ" className={TOOLBAR_BUTTON}>
                  A+
                </button>
              </div>
            </div>
          </div>

          <div className="hidden shrink-0 items-center gap-4 text-xs text-[#ABACA6] min-[1120px]:flex" aria-label="Phím tắt">
            {SHORTCUTS.map(([key, label]) => (
              <span key={key} className="inline-flex items-center gap-1">
                <kbd className="rounded border border-[#3A3D35] bg-[#171815] px-1 py-0.5 font-mono text-[13px] text-[#F7F3E8]">{key}</kbd>
                {label}
              </span>
            ))}
          </div>
        </div>
      </footer>
    </motion.div>,
    document.body,
  );
}
