"use client";

import { useEffect, useState } from "react";
import BlockButton from "@/components/community/BlockButton";
import Button from "@/components/ui/Button";
import { deleteCommunityComment, getCommunityComment, type CommunityComment } from "@/lib/community";

/** The comment behind a report, as it reads now, with moderator actions. */
export default function ReportedComment({ moderatorUid, postId, commentId, replyId }: {
  moderatorUid: string;
  postId: string;
  commentId: string;
  replyId?: string;
}) {
  const [comment, setComment] = useState<CommunityComment | null>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    getCommunityComment(postId, { commentId, replyId }).then(
      (result) => { if (active) setComment(result); },
      () => { if (active) setError("Không thể tải bình luận bị báo cáo."); },
    );
    return () => { active = false; };
  }, [postId, commentId, replyId]);

  async function remove() {
    if (busy || !window.confirm("Xoá bình luận này?")) return;
    setBusy(true);
    setError("");
    try {
      await deleteCommunityComment(postId, { commentId, replyId });
      setComment(null);
    } catch {
      setError("Không thể xoá bình luận.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2 rounded-lg bg-background p-3 text-sm">
      {error && <p role="alert" className="text-danger">{error}</p>}
      {comment === undefined && !error && <p role="status">Đang tải bình luận…</p>}
      {(comment === null || comment?.deleted) && <p className="italic text-muted-foreground">Bình luận đã xoá</p>}
      {comment && !comment.deleted && (
        <>
          <p className="text-xs font-semibold text-muted-foreground wrap-anywhere">
            Hiện tại · {comment.authorName} <span className="font-mono font-normal">#{comment.authorUid.slice(0, 8)}</span>
          </p>
          <p className="whitespace-pre-wrap wrap-anywhere">{comment.body}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void remove()}>Xoá bình luận</Button>
            <BlockButton moderatorUid={moderatorUid} uid={comment.authorUid} name={comment.authorName} />
          </div>
        </>
      )}
    </div>
  );
}
