"use client";

import { useEffect } from "react";

/**
 * Keeps the screen awake while `active` is true (Screen Wake Lock API).
 * Browsers release the lock when the tab is hidden, so it is re-acquired on return.
 * Calls `onUnsupported` once when the API is missing or the request is refused.
 */
export function useWakeLock(active: boolean, onUnsupported?: () => void) {
  useEffect(() => {
    if (!active) return;

    if (!("wakeLock" in navigator)) {
      onUnsupported?.();
      return;
    }

    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    let pending = false;

    const request = async () => {
      // Avoid holding two locks if visibility flips while a request is in flight.
      if (pending) return;
      pending = true;
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled) {
          await lock.release();
          return;
        }
        sentinel = lock;
      } catch {
        onUnsupported?.();
      } finally {
        pending = false;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && (!sentinel || sentinel.released)) {
        void request();
      }
    };

    void request();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      void sentinel?.release();
      sentinel = null;
    };
    // onUnsupported is intentionally excluded: callers pass inline callbacks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
