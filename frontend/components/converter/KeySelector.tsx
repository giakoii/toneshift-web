"use client";

import { CHROMATIC_SCALE } from "@/constants/musical-keys";
import { formatKeyLabel } from "@/lib/key-spelling";
import { useConverterDraft } from "./ConverterDraftProvider";
import { ChevronDown } from "lucide-react";

interface KeySelectorProps {
  variant: "from" | "to";
}

export default function KeySelector({ variant }: KeySelectorProps) {
  const fromKey = useConverterDraft((s) => s.fromKey);
  const mode = useConverterDraft((s) => s.fromMode);
  const toKey = useConverterDraft((s) => s.toKey);
  const setFromKey = useConverterDraft((s) => s.setFromKey);
  const setToKey = useConverterDraft((s) => s.setToKey);

  const isSource = variant === "from";
  const value = isSource ? fromKey : toKey;
  const onChange = isSource ? setFromKey : setToKey;

  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-xs leading-4 font-medium text-muted-foreground lg:text-sm lg:leading-5 lg:font-semibold">
        {isSource ? "Tone gốc" : "Tone đích"}
      </span>
      <span className="relative">
        <select
          id={`key-selector-${variant}`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="min-h-11 w-full cursor-pointer appearance-none truncate rounded-lg border border-border bg-background py-2 pr-6 pl-2 font-mono text-xs text-foreground transition-colors hover:border-primary focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary lg:bg-card lg:pr-8 lg:pl-4 lg:text-sm"
        >
          {CHROMATIC_SCALE.map((key) => (
            <option key={key} value={key}>
              {formatKeyLabel(key, mode)}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-1.5 my-auto size-4 text-muted-foreground lg:right-3"
        />
      </span>
    </label>
  );
}
