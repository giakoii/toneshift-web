"use client";

import { useEffect, useState, useTransition } from "react";
import Button from "@/components/ui/Button";
import { createShare, getShareCode, revokeShare } from "@/lib/shared-songs";
import { toast } from "@/store/toastStore";

export default function SongSharingActions({ uid, songId }: { uid: string; songId: string }) {
  const [code, setCode] = useState<string | null>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    let active = true;
    getShareCode(uid, songId).then(
      (value) => { if (active) setCode(value); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [uid, songId, attempt]);

  const url = code ? new URL(`/s/${code}`, window.location.origin).href : "";

  function reload() {
    setFailed(false);
    setCode(undefined);
    setAttempt((n) => n + 1);
  }

  function makeLink() {
    startTransition(async () => {
      try {
        setCode(await createShare(uid, songId));
        toast.success("Đã tạo liên kết chia sẻ");
      } catch {
        toast.error("Không thể tạo liên kết. Vui lòng thử lại.");
      }
    });
  }

  function removeLink() {
    if (!code) return;
    startTransition(async () => {
      try {
        await revokeShare(uid, songId, code);
        setCode(null);
        toast.success("Đã thu hồi liên kết");
      } catch {
        toast.error("Không thể thu hồi liên kết. Đang tải lại trạng thái.");
        reload();
      } finally {
        setConfirming(false);
      }
    });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Đã sao chép liên kết");
    } catch {
      toast.error("Hãy chọn và sao chép liên kết trong ô bên dưới.");
    }
  }

  return (
    <section aria-labelledby="song-share-heading" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <h2 id="song-share-heading" className="font-display text-lg font-bold">Chia sẻ bằng link</h2>
      {failed ? (
        <>
          <p role="alert" className="text-sm">Không thể tải trạng thái chia sẻ.</p>
          <Button type="button" variant="outline" onClick={reload}>Thử lại</Button>
        </>
      ) : code === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">Đang tải liên kết…</p>
      ) : code ? (
        <>
          <p className="text-sm text-muted-foreground">
            Ai có link cũng có thể xem bản đã lưu tại thời điểm tạo liên kết.
          </p>
          <input aria-label="Liên kết chia sẻ" readOnly value={url} onFocus={(event) => event.target.select()}
            className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm" />
          {confirming ? (
            <>
              <p className="text-sm">Thu hồi để người nhận không mở được liên kết này nữa?</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirming(false)}>Hủy</Button>
                <Button type="button" variant="danger" isLoading={pending} onClick={removeLink}>Xác nhận thu hồi</Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={copyLink}>Sao chép link</Button>
              <Button type="button" variant="outline" onClick={() => setConfirming(true)}>Thu hồi link</Button>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Tạo link xem bản đã lưu. Người có link có thể mở mà không cần đăng nhập.</p>
          <Button type="button" variant="outline" isLoading={pending} onClick={makeLink}>Tạo link chia sẻ</Button>
        </>
      )}
    </section>
  );
}
