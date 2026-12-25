"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import Button from "@/components/ui/Button";
import { formatKeyLabel } from "@/lib/key-spelling";
import { listLibraryDrafts, saveLibrarySong } from "@/lib/song-library";
import { toast } from "@/store/toastStore";
import {
  clearHistory,
  draftSignature,
  flushConverterHistory,
  removeHistoryEntry,
  restoreHistoryEntry,
  startConverterHistory,
  suggestTitle,
  useHistoryStore,
} from "./converterHistory";
import { paperActionClass } from "./workbenchStyles";

export default function RecentHistory() {
  const { firebaseUser } = useAuth();
  const entries = useHistoryStore((state) => state.entries);
  const [confirming, setConfirming] = useState(false);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    startConverterHistory();
  }, []);

  async function importToLibrary(uid: string) {
    setImporting(true);
    try {
      flushConverterHistory();
      const saved = new Set((await listLibraryDrafts(uid)).map(draftSignature));
      let added = 0;
      let skipped = 0;
      for (const entry of useHistoryStore.getState().entries) {
        const signature = draftSignature(entry);
        if (saved.has(signature)) {
          skipped++;
        } else {
          await saveLibrarySong(uid, suggestTitle(entry.inputText), entry);
          saved.add(signature);
          added++;
        }
        removeHistoryEntry(entry);
      }
      toast.success(`Đã lưu ${added} bài vào thư viện${skipped ? `, bỏ qua ${skipped} bài đã có` : ""}`);
    } catch {
      toast.error("Không thể lưu hết lịch sử. Các bài chưa lưu vẫn còn, vui lòng thử lại.");
    } finally {
      setImporting(false);
    }
  }

  if (!entries.length) return null;

  return (
    <section aria-labelledby="recent-heading" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="recent-heading" className="text-base leading-6 font-semibold">Gần đây</h2>
        {confirming ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Xóa toàn bộ lịch sử?</span>
            <Button type="button" variant="outline" onClick={() => setConfirming(false)}>Hủy</Button>
            <Button type="button" variant="danger" onClick={() => { clearHistory(); setConfirming(false); }}>Xác nhận xóa</Button>
          </div>
        ) : (
          <button type="button" className={paperActionClass} disabled={importing} onClick={() => setConfirming(true)}>
            Xóa lịch sử
          </button>
        )}
      </div>
      {firebaseUser && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <p>Lịch sử này chỉ nằm trên trình duyệt.</p>
          <Button type="button" variant="outline" isLoading={importing} onClick={() => importToLibrary(firebaseUser.uid)}>
            Lưu lịch sử vào thư viện
          </Button>
        </div>
      )}
      <ul className="divide-y divide-border">
        {entries.map((entry) => (
          <li key={draftSignature(entry)} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{suggestTitle(entry.inputText)}</p>
              <p className="text-xs text-muted-foreground">
                {formatKeyLabel(entry.fromKey, entry.fromMode)} → {formatKeyLabel(entry.toKey, entry.fromMode)}
                {" · "}{new Date(entry.savedAt).toLocaleString("vi-VN")}
              </p>
            </div>
            <button type="button" className={`${paperActionClass} shrink-0`} disabled={importing}
              onClick={() => restoreHistoryEntry(entry)}>
              Khôi phục
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
