"use client";

import { useState } from "react";
import { blockUser, isUserBlocked, unblockUser } from "@/lib/community";

/** Moderator control. The current state is read on click, so every copy of the button stays accurate. */
export default function BlockButton({ moderatorUid, uid, name }: { moderatorUid: string; uid: string; name?: string | null }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (uid === moderatorUid) return null;

  async function toggle() {
    setBusy(true);
    setMessage("");
    const label = name || `người dùng ${uid.slice(0, 8)}…`;
    try {
      const blocked = await isUserBlocked(uid);
      if (!window.confirm(blocked
        ? `${label} đang bị chặn. Bỏ chặn?`
        : `Chặn ${label}? Người này sẽ không thể đăng bài, bình luận, thích, đánh giá hay báo cáo.`)) return;
      if (blocked) await unblockUser(uid);
      else await blockUser(moderatorUid, uid, name);
      setMessage(blocked ? "Đã bỏ chặn" : "Đã chặn");
    } catch {
      setMessage("Không thể cập nhật");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2 text-xs">
      <button type="button" onClick={() => void toggle()} disabled={busy} className="text-muted-foreground underline hover:text-danger disabled:opacity-50">Chặn / bỏ chặn</button>
      {message && <span role="status">{message}</span>}
    </span>
  );
}
