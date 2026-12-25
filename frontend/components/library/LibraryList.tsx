"use client";

import Link from "next/link";
import { BookOpen, ChevronRight, LoaderCircle, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { formatKeyLabel } from "@/lib/key-spelling";
import { deleteLibrarySong, listLibrarySongs, type LibraryCursor, type LibrarySongSummary } from "@/lib/song-library";

const updatedAtFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" });

function TonePair({ song }: { song: LibrarySongSummary }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <span className="rounded-md border border-border bg-background px-2 py-1">{formatKeyLabel(song.fromKey, song.fromMode)}</span>
      <ChevronRight aria-hidden="true" className="size-4 text-primary" />
      <span className="rounded-md border border-border bg-background px-2 py-1">{formatKeyLabel(song.toKey, song.fromMode)}</span>
    </div>
  );
}

export default function LibraryList({ uid }: { uid: string }) {
  const [songs, setSongs] = useState<LibrarySongSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<LibraryCursor | undefined>();
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    listLibrarySongs(uid).then(
      ({ songs, nextCursor }) => {
        if (!active) return;
        setSongs(songs);
        setNextCursor(nextCursor);
        setIsLoading(false);
      },
      () => {
        if (!active) return;
        setError("Không thể tải thư viện. Vui lòng thử lại.");
        setIsLoading(false);
      },
    );
    return () => { active = false; };
  }, [uid, attempt]);

  function retry() {
    setIsLoading(true);
    setError(null);
    setAttempt((value) => value + 1);
  }

  async function loadMore() {
    if (!nextCursor || isLoadingMore || deletingId) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const result = await listLibrarySongs(uid, nextCursor);
      setSongs((current) => {
        const ids = new Set(current.map((song) => song.id));
        return [...current, ...result.songs.filter((song) => !ids.has(song.id))];
      });
      setNextCursor(result.nextCursor);
    } catch {
      setError("Không thể tải thêm bài. Vui lòng thử lại.");
    } finally {
      setIsLoadingMore(false);
    }
  }

  async function removeSong(song: LibrarySongSummary) {
    if (deletingId || isLoadingMore) return;
    setDeletingId(song.id);
    setError(null);
    try {
      await deleteLibrarySong(uid, song.id);
      setSongs((current) => current.filter((item) => item.id !== song.id));
      setConfirmingId(null);
    } catch {
      setError(`Không thể xóa «${song.title}». Bạn có thể thử lại.`);
    } finally {
      setDeletingId(null);
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-56 items-center justify-center rounded-xl border border-border bg-card p-8">
        <p role="status" className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />Đang tải thư viện…
        </p>
      </div>
    );
  }
  if (error && songs.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center">
        <p role="alert" className="text-sm text-danger">{error}</p>
        <button type="button" onClick={retry} className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90">Thử lại</button>
      </div>
    );
  }
  if (songs.length === 0 && !nextCursor) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center sm:p-12">
        <BookOpen aria-hidden="true" className="mx-auto size-8 text-primary" />
        <h2 className="mt-4 font-display text-xl font-bold">Thư viện đang trống</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">Lưu một bài cảm âm từ công cụ Đổi tone để mở lại ở đây.</p>
        <Link href="/converter" className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90">Đổi tone một bài</Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="grid gap-3">
        {songs.map((song) => {
          const isConfirming = confirmingId === song.id;
          const isDeleting = deletingId === song.id;
          return (
            <article key={song.id} className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <Link href={`/library/${song.id}`} className="inline-flex max-w-full items-center gap-2 rounded font-semibold hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
                    <span className="truncate">{song.title}</span>
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-primary" />
                  </Link>
                  <div className="mt-3"><TonePair song={song} /></div>
                  <p className="mt-3 text-xs text-muted-foreground">
                    Chỉnh sửa <time dateTime={song.updatedAt.toISOString()}>{updatedAtFormat.format(song.updatedAt)}</time>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(deletingId) || isLoadingMore}
                  onClick={() => setConfirmingId(isConfirming ? null : song.id)}
                  aria-label={"Xóa " + song.title}
                  aria-expanded={isConfirming}
                  className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-lg border border-border px-3 text-sm text-muted-foreground hover:border-danger hover:text-danger disabled:opacity-60"
                >
                  <Trash2 aria-hidden="true" className="size-4" />Xóa
                </button>
              </div>
              {isConfirming && (
                <div className="mt-4 flex flex-col gap-3 rounded-lg border border-danger/30 bg-background p-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-foreground">Xóa bài này khỏi thư viện?</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setConfirmingId(null)} disabled={isDeleting} className="min-h-10 rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted disabled:opacity-60">Hủy</button>
                    <button type="button" onClick={() => void removeSong(song)} disabled={isDeleting || isLoadingMore} className="min-h-10 rounded-lg bg-danger px-3 text-sm font-semibold text-danger-foreground hover:opacity-90 disabled:opacity-60">
                      {isDeleting ? "Đang xóa…" : "Xóa bài"}
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
      {nextCursor && (
        <button type="button" onClick={() => void loadMore()} disabled={isLoadingMore || Boolean(deletingId)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted disabled:opacity-60">
          {isLoadingMore && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          {isLoadingMore ? "Đang tải…" : "Tải thêm"}
        </button>
      )}
    </div>
  );
}
