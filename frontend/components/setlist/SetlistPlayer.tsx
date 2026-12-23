"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, ListMusic, LoaderCircle, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type TouchEvent } from "react";
import { formatKeyLabel } from "@/lib/key-spelling";
import { getLibrarySong, type LibrarySong } from "@/lib/song-library";
import { getSetlist, type Setlist } from "@/lib/setlists";
import { ConverterDraftProvider, useConverterDraft } from "@/components/converter/ConverterDraftProvider";

type SongCache = Record<string, LibrarySong | null | undefined>;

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
  const [songs, setSongs] = useState<SongCache>({});
  const [error, setError] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const touchStart = useRef<number | null>(null);
  const cache = useRef<SongCache>({});

  const ensureSong = useCallback(async (songId: string) => {
    if (Object.prototype.hasOwnProperty.call(cache.current, songId)) return cache.current[songId];
    const song = await getLibrarySong(uid, songId).catch(() => null);
    cache.current[songId] = song;
    setSongs((current) => ({ ...current, [songId]: song }));
    return song;
  }, [uid]);

  useEffect(() => {
    let active = true;
    cache.current = {};
    getSetlist(uid, id).then(
      (value) => {
        if (!active) return;
        setSetlist(value);
        if (value?.songIds[0]) void ensureSong(value.songIds[0]);
        if (value?.songIds[1]) void ensureSong(value.songIds[1]);
      },
      () => { if (active) setError("Không thể mở setlist để biểu diễn."); },
    );
    return () => { active = false; };
  }, [uid, id, ensureSong]);

  useEffect(() => {
    if (!setlist) return;
    const currentId = setlist.songIds[currentIndex];
    const nextId = setlist.songIds[currentIndex + 1];
    if (currentId) void ensureSong(currentId);
    // Prefetch the next item as soon as the current item changes.
    if (nextId) void ensureSong(nextId);
  }, [currentIndex, setlist, ensureSong]);

  function move(offset: -1 | 1) {
    if (!setlist) return;
    setCurrentIndex((index) => Math.max(0, Math.min(setlist.songIds.length - 1, index + offset)));
  }

  function handleTouchEnd(event: TouchEvent) {
    if (touchStart.current === null) return;
    const distance = event.changedTouches[0].clientX - touchStart.current;
    touchStart.current = null;
    if (Math.abs(distance) < 48) return;
    // Swipe left advances; swipe right goes back.
    move(distance < 0 ? 1 : -1);
  }

  if (setlist === undefined) {
    return <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white"><p role="status" className="inline-flex items-center gap-2 text-sm text-white/70"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Đang tải setlist…</p></div>;
  }
  if (error || setlist === null) {
    return <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-4 text-center text-white"><p role="alert" className="text-sm text-red-300">{error ?? "Không tìm thấy setlist."}</p><Link href="/setlists" className="inline-flex min-h-11 items-center rounded-lg border border-white/20 px-4 text-sm font-semibold hover:bg-white/10">Về setlist</Link></div>;
  }
  if (setlist.songIds.length === 0) {
    return <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-4 text-center text-white"><ListMusic aria-hidden="true" className="size-10 text-primary" /><p className="text-lg font-semibold">Setlist đang trống</p><p className="max-w-sm text-sm text-white/60">Thêm bài hát trước khi bắt đầu biểu diễn.</p><Link href={`/setlists/${id}`} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Chỉnh sửa setlist</Link></div>;
  }

  const currentId = setlist.songIds[currentIndex];
  const currentSong = songs[currentId];
  return (
    <main
      className="fixed inset-0 z-[100] flex min-h-screen flex-col bg-slate-950 text-white"
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") move(1);
        if (event.key === "ArrowLeft") move(-1);
      }}
      onTouchStart={(event) => { touchStart.current = event.touches[0].clientX; }}
      onTouchEnd={handleTouchEnd}
      tabIndex={-1}
      style={{ touchAction: "pan-y" }}
    >
      <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3 sm:px-8">
        <div className="flex min-w-0 items-center gap-3"><ListMusic aria-hidden="true" className="size-5 shrink-0 text-primary" /><p className="truncate text-sm font-semibold text-white/80">{setlist.name}</p></div>
        <Link href={`/setlists/${id}`} aria-label="Đóng chế độ biểu diễn" className="inline-flex size-10 items-center justify-center rounded-lg border border-white/10 text-white/70 hover:bg-white/10 hover:text-white"><X aria-hidden="true" className="size-5" /></Link>
      </header>
      <div className="min-h-0 flex-1">
        {currentSong === undefined ? <div className="flex h-full items-center justify-center"><p role="status" className="inline-flex items-center gap-2 text-sm text-white/70"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Đang tải bài hát…</p></div> : currentSong === null ? <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center"><p className="text-lg font-semibold text-red-300">Bài hát không còn khả dụng</p><p className="text-sm text-white/60">Bài này đã bị xóa khỏi thư viện nhưng vẫn được giữ trong setlist.</p></div> : <ConverterDraftProvider key={currentSong.id} draft={currentSong}><PlayerSong song={currentSong} showOriginal={showOriginal} /></ConverterDraftProvider>}
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/10 px-4 py-3 sm:px-8">
        <button type="button" onClick={() => move(-1)} disabled={currentIndex === 0} aria-label="Bài trước" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-semibold text-white/80 hover:bg-white/10 disabled:opacity-30"><ChevronLeft aria-hidden="true" className="size-5" /> Trước</button>
        <div className="flex items-center gap-3 text-sm text-white/60"><span aria-live="polite">{currentIndex + 1} / {setlist.songIds.length}</span><button type="button" onClick={() => setShowOriginal((value) => !value)} className="min-h-10 rounded-lg border border-white/10 px-3 text-xs font-semibold text-white/80 hover:bg-white/10">{showOriginal ? "Xem bản đổi tone" : "Xem tone gốc"}</button></div>
        <button type="button" onClick={() => move(1)} disabled={currentIndex === setlist.songIds.length - 1} aria-label="Bài tiếp theo" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-semibold text-white/80 hover:bg-white/10 disabled:opacity-30">Sau <ChevronRight aria-hidden="true" className="size-5" /></button>
      </footer>
    </main>
  );
}
