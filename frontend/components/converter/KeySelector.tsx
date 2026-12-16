"use client";

import { CHROMATIC_SCALE } from "@/constants/musical-keys";
import { formatKeyLabel } from "@/lib/key-spelling";
import { useConverterStore } from "@/store/converterStore";
import { ChevronDown } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface KeySelectorProps {
  variant: "from" | "to";
}

export default function KeySelector({ variant }: KeySelectorProps) {
  const fromKey = useConverterStore((s) => s.fromKey);
  const mode = useConverterStore((s) => s.fromMode);
  const toKey = useConverterStore((s) => s.toKey);
  const setFromKey = useConverterStore((s) => s.setFromKey);
  const setToKey = useConverterStore((s) => s.setToKey);

  const value = variant === "from" ? fromKey : toKey;
  const onChange = variant === "from" ? setFromKey : setToKey;
  const label = variant === "from" ? "Tone gốc" : "Tone đích";
  const displayValue = formatKeyLabel(value, mode);
  const id = `key-selector-${variant}`;

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-xs font-semibold text-muted-foreground uppercase tracking-wider shrink-0">
        {label}
      </label>
      <div className="relative overflow-hidden rounded-xl">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`
            appearance-none cursor-pointer relative z-10
            pl-3 pr-8 py-2
            w-36
            rounded-xl text-sm font-semibold
            bg-white/[0.07] border border-white/[0.1]
            text-transparent
            hover:bg-white/[0.12]
            focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background
            transition-colors duration-200
          `}
        >
          {CHROMATIC_SCALE.map((key) => (
            <option key={key} value={key} className="bg-card text-foreground">
              {formatKeyLabel(key, mode)}
            </option>
          ))}
        </select>
        
        {/* Animated Label */}
        <div className="pointer-events-none absolute inset-y-0 left-3 right-8 flex items-center justify-start z-0 overflow-hidden">
          <AnimatePresence mode="popLayout">
            <motion.span
              key={displayValue}
              initial={{ y: -20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 20, opacity: 0 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className="text-sm font-semibold text-white whitespace-nowrap block"
            >
              {displayValue}
            </motion.span>
          </AnimatePresence>
        </div>

        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-0" />
      </div>
    </div>
  );
}
