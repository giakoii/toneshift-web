import { useCallback, useEffect, useRef, useState } from "react";
import { startMeasurePlayback } from "@/lib/sheet/playback";
import type { SheetTransposition } from "@/lib/sheet/transpose";
import type { SheetEvent } from "@/lib/sheet/types";

export type SheetPlaybackMode = "original" | "transpose";

const noActiveEvents: ReadonlySet<string> = new Set();

export function useSheetPlayback() {
  const context = useRef<AudioContext | null>(null);
  const session = useRef<ReturnType<typeof startMeasurePlayback> | null>(null);
  const frame = useRef<number | null>(null);
  const generation = useRef(0);
  const [mode, setMode] = useState<SheetPlaybackMode | null>(null);
  const [activeEventIds, setActiveEventIds] = useState(noActiveEvents);
  const [error, setError] = useState("");

  const clearSession = useCallback(() => {
    generation.current += 1;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    session.current?.stop();
    session.current = null;
  }, []);

  const stop = useCallback(() => {
    clearSession();
    setMode(null);
    setActiveEventIds(noActiveEvents);
    setError("");
  }, [clearSession]);

  useEffect(() => () => {
    clearSession();
    const audio = context.current;
    context.current = null;
    if (audio && audio.state !== "closed") void audio.close().catch(() => {});
  }, [clearSession]);

  async function play(nextMode: SheetPlaybackMode, events: readonly SheetEvent[], bpm: number, transposition?: SheetTransposition) {
    stop();
    const currentGeneration = generation.current;
    setMode(nextMode);
    try {
      const audio = context.current ??= new AudioContext();
      await audio.resume();
      if (currentGeneration !== generation.current) return;

      const playback = startMeasurePlayback(audio, events, bpm, transposition);
      session.current = playback;
      let highlighted = noActiveEvents;

      function updateHighlight() {
        if (playback.isFinished()) {
          stop();
          return;
        }
        const ids = playback.getActiveEventIds();
        if (ids.length !== highlighted.size || ids.some((id) => !highlighted.has(id))) {
          highlighted = ids.length ? new Set(ids) : noActiveEvents;
          setActiveEventIds(highlighted);
        }
        frame.current = requestAnimationFrame(updateHighlight);
      }

      updateHighlight();
    } catch (cause) {
      if (currentGeneration !== generation.current) return;
      stop();
      setError(cause instanceof RangeError
        ? cause.message
        : "Không thể phát âm thanh. Hãy kiểm tra âm thanh của trình duyệt rồi thử lại.");
    }
  }

  return { mode, activeEventIds, error, play, stop };
}
