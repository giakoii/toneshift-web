"use client";

import Link from "next/link";
import { CalendarDays, ListMusic, LoaderCircle, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { deleteSetlist, listSetlists, type SetlistCursor, type SetlistSummary } from "@/lib/setlists";
import ConfirmDialog from "@/components/ui/ConfirmDialog";

const dateFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" });

export default function SetlistList({ uid }: { uid: string }) {
  const [setlists, setSetlists] = useState<SetlistSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<SetlistCursor | undefined>();
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<SetlistSummary | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // ConfirmDialog calls onClose right after onConfirm, before `deletingId` has re-rendered.
  const deleting = useRef(false);

  useEffect(() => {
    let active = true;
    listSetlists(uid).then(
      ({ setlists: page, nextCursor: cursor }) => {
        if (!active) return;
        setSetlists(page);
        setNextCursor(cursor);
        setLoading(false);
      },
      () => {
        if (!active) return;
        setError("Không thể tải setlist. Vui lòng thử lại.");
        setLoading(false);
      },
    );
    return () => { active = false; };
  }, [uid, attempt]);

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const result = await listSetlists(uid, nextCursor);
      setSetlists((current) => {
        const ids = new Set(current.map((setlist) => setlist.id));
        return [...current, ...result.setlists.filter((setlist) => !ids.has(setlist.id))];
      });
      setNextCursor(result.nextCursor);
    } catch {
      setError("Không thể tải thêm setlist. Vui lòng thử lại.");
    } finally {
      setLoadingMore(false);
    }
  }

  async function removeSetlist() {
    if (!confirming || deleting.current) return;
    deleting.current = true;
    setDeletingId(confirming.id);
    setError(null);
    try {
      await deleteSetlist(uid, confirming.id);
      setSetlists((current) => current.filter((setlist) => setlist.id !== confirming.id));
    } catch {
      setError(`Không thể xóa «${confirming.name}». Bạn có thể thử lại.`);
    } finally {
      deleting.current = false;
      setConfirming(null);
      setDeletingId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-56 items-center justify-center rounded-xl border border-border bg-card p-8">
        <p role="status" className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Đang tải setlist…
        </p>
      </div>
    );
  }

  if (error && setlists.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center">
        <p role="alert" className="text-sm text-danger">{error}</p>
        <button type="button" onClick={() => setAttempt((value) => value + 1)} className="mt-4 min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90">
          Thử lại
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {setlists.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center sm:p-12">
          <ListMusic aria-hidden="true" className="mx-auto size-9 text-primary" />
          <h2 className="mt-4 font-display text-xl font-bold">Chưa có setlist</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">Tạo một danh sách bài hát cho buổi diễn tiếp theo.</p>
          <Link href="/setlists/new" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90">
            <Plus aria-hidden="true" className="size-4" /> Tạo setlist
          </Link>
        </div>
      ) : (
        <>
          <div className="grid gap-3">
            {setlists.map((setlist) => (
              <article key={setlist.id} className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <Link href={`/setlists/${setlist.id}`} className="text-lg font-semibold hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
                      {setlist.name}
                    </Link>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5"><ListMusic aria-hidden="true" className="size-4" />{setlist.songIds.length} bài</span>
                      <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="size-4" />{dateFormat.format(setlist.updatedAt)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirming(setlist)}
                    disabled={Boolean(deletingId)}
                    aria-label={`Xóa ${setlist.name}`}
                    className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-lg border border-border px-3 text-sm text-muted-foreground hover:border-danger hover:text-danger disabled:opacity-60 sm:self-center"
                  >
                    <Trash2 aria-hidden="true" className="size-4" /> Xóa
                  </button>
                </div>
              </article>
            ))}
          </div>
          {nextCursor && (
            <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted disabled:opacity-60">
              {loadingMore && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
              {loadingMore ? "Đang tải…" : "Tải thêm"}
            </button>
          )}
        </>
      )}
      <ConfirmDialog
        isOpen={Boolean(confirming)}
        title="Xóa setlist?"
        description={confirming ? `Setlist «${confirming.name}» sẽ bị xóa khỏi thư viện của bạn.` : ""}
        confirmLabel={deletingId ? "Đang xóa…" : "Xóa setlist"}
        onConfirm={() => void removeSetlist()}
        onClose={() => { if (!deleting.current) setConfirming(null); }}
      />
    </div>
  );
}
