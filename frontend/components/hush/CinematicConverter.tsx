"use client";

import { useState } from "react";
import { ArrowRight, ArrowRightLeft, ChevronDown } from "lucide-react";
import { CHROMATIC_SCALE, KEY_DISPLAY_NAMES } from "@/constants/musical-keys";
import { transposeText } from "@/lib/transpose";

const EXAMPLE_CHORDS = "Am   F    C    G";
const EXAMPLE_LYRIC = "Mình đàn qua một chiều mưa";

function ExampleKey({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="relative flex min-w-0 items-center">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 w-[72px] cursor-pointer appearance-none rounded-sm bg-transparent pl-1 pr-3.5 font-mono text-xs text-current hover:bg-background/75 min-[380px]:w-[78px]"
      >
        {CHROMATIC_SCALE.map((key, index) => (
          <option value={key} key={key} className="bg-background text-foreground">{KEY_DISPLAY_NAMES[index]}</option>
        ))}
      </select>
      <ChevronDown size={11} className="pointer-events-none absolute right-0.5" aria-hidden="true" />
    </label>
  );
}

function ExamplePane({ label, chords, result = false }: { label: string; chords: string; result?: boolean }) {
  return (
    <div className={`min-w-0 rounded-lg border bg-background p-3 lg:p-4 ${result ? "border-primary text-primary" : "border-border"}`}>
      <p className={`mb-1 text-xs font-medium ${result ? "text-primary" : "text-muted-foreground"}`}>{label}</p>
      <p className="whitespace-pre-wrap font-mono text-sm/6 font-bold">{chords}</p>
      <p className="text-sm/6 text-foreground">{EXAMPLE_LYRIC}</p>
    </div>
  );
}

function StaffPreview({ from, to }: { from: string; to: string }) {
  return (
    <div className="rounded-lg border border-border bg-background px-2 py-1 lg:px-4 lg:py-2">
      <svg viewBox="0 0 520 76" fill="none" className="h-14 w-full lg:h-[76px]" aria-hidden="true">
        <g stroke="#8a726c" opacity={0.45}>
          {[18, 28, 38, 48, 58].map((y) => <path key={y} d={`M8 ${y}h504`} />)}
        </g>
        <path d="M32 62c4 0 7-4 7-9 0-7-8-9-10-17s4-22 9-26c3 3 2 13-4 20S22 44 25 52s12 7 16 1-1-9-5-9-6 3-4 7M36 10v56" className="stroke-foreground" strokeWidth="2" strokeLinecap="round" />
        <g className="fill-foreground stroke-foreground" strokeWidth="1.6">
          <ellipse cx="84" cy="58" rx="5" ry="3.4" transform="rotate(-18 84 58)" />
          <ellipse cx="122" cy="48" rx="5" ry="3.4" transform="rotate(-18 122 48)" />
          <ellipse cx="160" cy="38" rx="5" ry="3.4" transform="rotate(-18 160 38)" />
          <path d="M89 58V26m38 22V18m38 20V12" />
        </g>
        <path d="M214 18v40m6-40v40" stroke="#8a726c" strokeWidth="1.5" />
        <path d="M242 38h34l-7-6m7 6-7 6" className="stroke-primary" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <g className="fill-primary stroke-primary" strokeWidth="1.6">
          <ellipse cx="338" cy="43" rx="5" ry="3.4" transform="rotate(-18 338 43)" />
          <ellipse cx="378" cy="33" rx="5" ry="3.4" transform="rotate(-18 378 33)" />
          <ellipse cx="418" cy="23" rx="5" ry="3.4" transform="rotate(-18 418 23)" />
          <path d="M343 43V14m40 19V10m40 13v31" />
        </g>
        <path d="M504 18v40" className="stroke-foreground" strokeWidth="1.5" />
        <path d="M510 18v40" className="stroke-foreground" strokeWidth="3" />
        <text x="72" y="13" className="fill-muted-foreground font-mono text-[11px] font-bold">{from}</text>
        <text x="305" y="13" className="fill-primary font-mono text-[11px] font-bold">{to}</text>
      </svg>
    </div>
  );
}

export function CinematicConverter() {
  const [from, setFrom] = useState("C");
  const [to, setTo] = useState("G");
  const fromLabel = KEY_DISPLAY_NAMES[CHROMATIC_SCALE.indexOf(from)];
  const toLabel = KEY_DISPLAY_NAMES[CHROMATIC_SCALE.indexOf(to)];

  return (
    <article id="converter" aria-labelledby="example-heading" className="min-w-0 space-y-4 rounded-xl border border-border bg-card p-4 lg:p-6">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3 lg:pb-4">
        <h2 id="example-heading" className="text-sm font-semibold tracking-normal">
          <span className="lg:hidden">Ví dụ tức thì</span>
          <span className="hidden lg:inline">Chiều Mưa Qua Phố</span>
        </h2>
        <div className="flex items-center rounded-sm border border-border bg-muted px-1 text-muted-foreground">
          <ExampleKey label="Tone gốc của ví dụ" value={from} onChange={setFrom} />
          <button
            type="button"
            aria-label="Đổi chiều tone của ví dụ"
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
            className="group flex size-11 shrink-0 items-center justify-center rounded-sm text-primary hover:bg-background"
          >
            <ArrowRight size={15} className="group-hover:hidden group-focus-visible:hidden" aria-hidden="true" />
            <ArrowRightLeft size={15} className="hidden group-hover:block group-focus-visible:block" aria-hidden="true" />
          </button>
          <span className="text-primary">
            <ExampleKey label="Tone đích của ví dụ" value={to} onChange={setTo} />
          </span>
        </div>
      </header>
      <StaffPreview from={fromLabel} to={toLabel} />
      <div className="grid gap-2 sm:grid-cols-2 lg:gap-4" aria-live="polite">
        <ExamplePane label={`Trước · ${fromLabel}`} chords={EXAMPLE_CHORDS} />
        <ExamplePane label={`Sau · ${toLabel}`} chords={transposeText(EXAMPLE_CHORDS, from, to)} result />
      </div>
    </article>
  );
}
