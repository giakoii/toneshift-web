"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, ListMusic, LoaderCircle, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type TouchEvent } from "react";
import { useWakeLock } from "@/hooks/useWakeLock";
import { formatKeyLabel } from "@/lib/key-spelling";
import { getLibrarySong, type LibrarySong } from "@/lib/song-library";
import { getSetlist, type Setlist } from "@/lib/setlists";
import { ConverterDraftProvider, useConverterDraft } from "@/components/converter/ConverterDraftProvider";
import { createCachedLoader, keyOffset, swipeOffset, type SongOffset } from "@/components/setlist/player-logic";

/** `undefined` = loading, `null` = deleted from the library, `"error"` = could not be loaded. */
type SongStates = Record<string, LibrarySong | null | "error" | undefined>;

function PlayerSong({ song, showOriginal }: { song: LibrarySong; showOriginal: boolean }) {
  const outputText = useConverterDraft((state) => state.outputText);
  const text = showOriginal ? song.inputText : outputText;
  return (
    <article className="mx-auto flex h-full w-full max-w-5xl flex-col px-4 py-5 sm:px-8 sm:py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-primary">{showOriginal ? "Tone gốc" : "Bản đã đổi tone"}</p>
          <h1 className="mt-1 truncate font-display text-2xl font-bold text-white sm:text-4xl">{song.title}</h1>
          <p className="mt-2 text-sm text-white/60">{formatKeyLabel(showOriginal ? song.fromKey : song.toKey, song.fromMode)}</p>
        </div>
      </div>
      <pre className="mt-6 min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-2xl border border-white/10 bg-white/[0.04] p-4 font-mono text-base leading-8 text-white/90 shadow-inner sm:p-8 sm:text-xl sm:leading-10">{text || "Bài hát chưa có nội dung."}</pre>
    </article>
  );
}

export default function SetlistPlayer({ uid, id }: { uid: string; id: string }) {
  const [setlist, setSetlist] = useState<Setlist | null | undefined>(undefined);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [songs, setSongs] = useState<SongStates>({});
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [direction, setDirection] = useState<SongOffset>(1);
  const [showOriginal, setShowOriginal] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  // uid and id are fixed for this component: SetlistAccessGate keys it by both.
  const [loadSong] = useState(() => createCachedLoader((songId) => getLibrarySong(uid, songId)));

  const ensureSong = useCallback((songId: string) => {
    loadSong(songId).then(
      (song) => setSongs((current) => ({ ...current, [songId]: song })),
      () => setSongs((current) => ({ ...current, [songId]: "error" })),
    );
  }, [loadSong]);

  useEffect(() => {
    let active = true;
    getSetlist(uid, id).then(
      (value) => {
        if (active) setSetlist(value);
      },
      () => { if (active) setError("Không thể mở setlist. Hãy kiểm tra kết nối mạng và thử lại."); },
    );
    return () => { active = false; };
  }, [uid, id, attempt]);

  useEffect(() => {
    if (!setlist) return;
    const currentId = setlist.songIds[currentIndex];
    const nextId = setlist.songIds[currentIndex + 1];
    if (currentId) ensureSong(currentId);
    // Prefetch the next item as soon as the current item changes.
    if (nextId) ensureSong(nextId);
  }, [currentIndex, setlist, ensureSong]);

  const songCount = setlist?.songIds.length ?? 0;
  // The screen must not sleep in the middle of a performance.
  useWakeLock(songCount > 0);
  const move = useCallback((offset: SongOffset) => {
    setDirection(offset);
    setCurrentIndex((index) => Math.max(0, Math.min(songCount - 1, index + offset)));
  }, [songCount]);

  // Listen on window so the arrow keys work before anything has been focused.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const offset = keyOffset(event);
      if (!offset) return;
      event.preventDefault();
      move(offset);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [move]);

  function handleTouchEnd(event: TouchEvent) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const offset = swipeOffset(event.changedTouches[0].clientX - start.x, event.changedTouches[0].clientY - start.y);
    if (offset) move(offset);
  }

  function retrySong(songId: string) {
    setSongs((current) => ({ ...current, [songId]: undefined }));
    ensureSong(songId);
  }

  if (error) {
    return <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-4 text-center text-white"><p role="alert" className="text-sm text-red-300">{error}</p><div className="flex flex-wrap justify-center gap-3"><button type="button" onClick={() => { setError(null); setAttempt((value) => value + 1); }} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Thử lại</button><Link href="/setlists" className="inline-flex min-h-11 items-center rounded-lg border border-white/20 px-4 text-sm font-semibold hover:bg-white/10">Về setlist</Link></div></div>;
  }
  if (setlist === undefined) {
    return <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white"><p role="status" className="inline-flex items-center gap-2 text-sm text-white/70"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Đang tải setlist…</p></div>;
  }
  if (setlist === null) {
    return <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-4 text-center text-white"><p role="alert" className="text-sm text-red-300">Không tìm thấy setlist.</p><Link href="/setlists" className="inline-flex min-h-11 items-center rounded-lg border border-white/20 px-4 text-sm font-semibold hover:bg-white/10">Về setlist</Link></div>;
  }
  if (setlist.songIds.length === 0) {
    return <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-4 text-center text-white"><ListMusic aria-hidden="true" className="size-10 text-primary" /><p className="text-lg font-semibold">Setlist đang trống</p><p className="max-w-sm text-sm text-white/60">Thêm bài hát trước khi bắt đầu biểu diễn.</p><Link href={`/setlists/${id}`} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Chỉnh sửa setlist</Link></div>;
  }

  const currentId = setlist.songIds[currentIndex];
  const currentSong = songs[currentId];
  return (
    <main
      className="fixed inset-0 z-[100] flex min-h-screen flex-col bg-slate-950 text-white"
      onTouchStart={(event) => {
        // A second finger means pinch or scroll, not a swipe.
        touchStart.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
      }}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={() => { touchStart.current = null; }}
      style={{ touchAction: "pan-y" }}
    >
      <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3 sm:px-8">
        <div className="flex min-w-0 items-center gap-3"><ListMusic aria-hidden="true" className="size-5 shrink-0 text-primary" /><p className="truncate text-sm font-semibold text-white/80">{setlist.name}</p></div>
        <Link href={`/setlists/${id}`} aria-label="Đóng chế độ biểu diễn" className="inline-flex size-10 items-center justify-center rounded-lg border border-white/10 text-white/70 hover:bg-white/10 hover:text-white"><X aria-hidden="true" className="size-5" /></Link>
      </header>
      <div className="min-h-0 flex-1 overflow-hidden">
        <div key={currentIndex} className={`h-full motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200 ${direction === 1 ? "motion-safe:slide-in-from-right-4" : "motion-safe:slide-in-from-left-4"}`}>
        {currentSong === undefined ? <div className="flex h-full items-center justify-center"><p role="status" className="inline-flex items-center gap-2 text-sm text-white/70"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Đang tải bài hát…</p></div> : currentSong === "error" ? <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center"><p role="alert" className="text-lg font-semibold text-red-300">Không tải được bài hát</p><p className="text-sm text-white/60">Hãy kiểm tra kết nối mạng rồi thử lại.</p><button type="button" onClick={() => retrySong(currentId)} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Thử lại</button></div> : currentSong === null ? <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center"><p className="text-lg font-semibold text-red-300">Bài hát không còn khả dụng</p><p className="text-sm text-white/60">Bài này đã bị xóa khỏi thư viện nhưng vẫn được giữ trong setlist.</p></div> : <ConverterDraftProvider key={currentSong.id} draft={currentSong}><PlayerSong song={currentSong} showOriginal={showOriginal} /></ConverterDraftProvider>}
        </div>
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/10 px-4 py-3 sm:px-8">
        <button type="button" onClick={() => move(-1)} disabled={currentIndex === 0} aria-label="Bài trước" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-semibold text-white/80 hover:bg-white/10 disabled:opacity-30"><ChevronLeft aria-hidden="true" className="size-5" /> Trước</button>
        <div className="flex items-center gap-3 text-sm text-white/60"><span aria-live="polite">{currentIndex + 1} / {setlist.songIds.length}</span><button type="button" onClick={() => setShowOriginal((value) => !value)} className="min-h-10 rounded-lg border border-white/10 px-3 text-xs font-semibold text-white/80 hover:bg-white/10">{showOriginal ? "Xem bản đổi tone" : "Xem tone gốc"}</button></div>
        <button type="button" onClick={() => move(1)} disabled={currentIndex === setlist.songIds.length - 1} aria-label="Bài tiếp theo" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-semibold text-white/80 hover:bg-white/10 disabled:opacity-30">Sau <ChevronRight aria-hidden="true" className="size-5" /></button>
      </footer>
    </main>
  );
}
