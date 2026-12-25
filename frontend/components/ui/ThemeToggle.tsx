"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import {
  getThemePreference,
  setThemePreference,
  subscribeThemePreference,
  THEME_PREFERENCES,
  type ThemePreference,
} from "@/lib/theme";

const OPTIONS = {
  light: { label: "Sáng", Icon: Sun },
  dark: { label: "Tối", Icon: Moon },
  system: { label: "Hệ thống", Icon: Monitor },
} as const;

const serverPreference = (): ThemePreference => "system";

export function ThemeToggle() {
  const preference = useSyncExternalStore(subscribeThemePreference, getThemePreference, serverPreference);

  return (
    <fieldset className="mt-1.5 border-t border-border pt-1.5">
      <legend className="sr-only">Giao diện</legend>
      <p aria-hidden="true" className="px-3 pb-1 text-xs font-semibold text-muted-foreground">Giao diện</p>
      <div className="grid grid-cols-3 gap-1">
        {THEME_PREFERENCES.map((value) => {
          const { label, Icon } = OPTIONS[value];
          return (
            <label key={value} className="flex min-h-11 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md border border-transparent text-[11px] text-muted-foreground hover:bg-card has-checked:border-primary has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-primary">
              <input
                type="radio"
                name="theme"
                value={value}
                checked={preference === value}
                onChange={() => setThemePreference(value)}
                className="sr-only"
              />
              <Icon size={16} aria-hidden="true" />
              {label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
