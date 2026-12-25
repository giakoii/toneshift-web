"use client";

import Link from "next/link";
import { Heart, LoaderCircle, MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import BlockButton from "@/components/community/BlockButton";
import {
  addCommunityComment,
  deleteCommunityComment,
  editCommunityComment,
  getCommentLikes,
  listCommunityComments,
  listCommunityReplies,
  MAX_COMMENT_LENGTH,
  MAX_LIKE_COUNT,
  MAX_REPORT_REASON_LENGTH,
  reportCommunityComment,
  setCommentLike,
  type CommentTarget,
  type CommunityComment,
  type CommunityCommentPageCursor,
} from "@/lib/community";

const dateFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" });
const actionClass = "text-xs text-muted-foreground underline hover:text-foreground disabled:opacity-50";

interface Viewer {
  postId: string;
  postOwnerUid: string;
  uid: string | null;
  moderator: boolean;
  blocked: boolean;
}

/** Errors thrown by the library are already in Vietnamese; Firebase errors are not. */
function errorText(reason: unknown, fallback: string) {
  return reason instanceof Error && !("code" in reason) ? reason.message : fallback;
}

function Composer({ label, submitLabel, initial = "", maxLength = MAX_COMMENT_LENGTH, onSubmit, onCancel }: {
  label: string;
  submitLabel: string;
  initial?: string;
  maxLength?: number;
  onSubmit: (text: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSubmit(text);
      setText("");
    } catch (reason) {
      setError(errorText(reason, "Không thể gửi. Vui lòng thử lại."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-3 space-y-2">
      <textarea aria-label={label} placeholder={label} value={text} onChange={(event) => setText(event.target.value)} maxLength={maxLength} rows={2} className="w-full rounded-xl border border-border bg-background p-3 text-sm outline-none ring-primary/30 focus:ring-2" />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={!text.trim() || busy} className="min-h-9 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50">{submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel} className={actionClass}>Huỷ</button>}
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </form>
  );
}

function LikeButton({ viewer, target }: { viewer: Viewer; target: CommentTarget }) {
  const { postId, uid, blocked } = viewer;
  const { commentId, replyId } = target;
  const [likes, setLikes] = useState<{ count: number; liked: boolean }>();
  const pending = useRef(false);

  useEffect(() => {
    let active = true;
    getCommentLikes(postId, { commentId, replyId }, uid).then(
      (result) => { if (active) setLikes(result); },
      () => {},
    );
    return () => { active = false; };
  }, [postId, commentId, replyId, uid]);

  async function toggle() {
    if (!uid || !likes || pending.current) return;
    pending.current = true;
    const previous = likes;
    setLikes({ liked: !previous.liked, count: previous.count + (previous.liked ? -1 : 1) });
    try {
      await setCommentLike(uid, postId, target, !previous.liked);
    } catch {
      setLikes(previous);
    } finally {
      pending.current = false;
    }
  }

  return (
    <button type="button" onClick={() => void toggle()} disabled={!uid || !likes || (blocked && !likes.liked)} aria-pressed={likes?.liked ?? false} aria-label={likes?.liked ? "Bỏ thích" : "Thích"} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary disabled:opacity-60">
      <Heart aria-hidden="true" className={`size-4 ${likes?.liked ? "fill-primary text-primary" : ""}`} />
      {likes && likes.count > MAX_LIKE_COUNT ? `${MAX_LIKE_COUNT}+` : likes?.count ?? 0}
    </button>
  );
}

function CommentCard({ viewer, comment, target, onReply, onChange, onRemove }: {
  viewer: Viewer;
  comment: CommunityComment;
  target: CommentTarget;
  onReply?: () => void;
  onChange: (next: CommunityComment) => void;
  onRemove: () => void;
}) {
  const { postId, postOwnerUid, uid, moderator, blocked } = viewer;
  const [mode, setMode] = useState<"view" | "edit" | "report">("view");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const own = uid === comment.authorUid;

  if (comment.deleted) {
    return <p className="rounded-xl border border-dashed border-border p-4 text-sm italic text-muted-foreground">Bình luận đã xoá</p>;
  }

  async function remove() {
    if (busy || !window.confirm("Xoá bình luận này?")) return;
    setBusy(true);
    setMessage("");
    try {
      await deleteCommunityComment(postId, target);
      onRemove();
    } catch {
      setMessage("Không thể xoá bình luận.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="rounded-xl border border-border bg-background p-4">
      <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted-foreground">
        {comment.authorName && <span className="wrap-anywhere">{comment.authorName}</span>}
        {/* Names are chosen by users, so the account id tells look-alikes apart. */}
        <span className="font-mono font-normal">#{comment.authorUid.slice(0, 8)}</span>
        {comment.authorUid === postOwnerUid && <span className="rounded border border-primary/40 px-1.5 text-primary">Chủ bài hát</span>}
      </p>
      {mode === "edit" && uid ? (
        <Composer label="Sửa bình luận" submitLabel="Lưu" initial={comment.body} onCancel={() => setMode("view")} onSubmit={async (text) => {
          const body = await editCommunityComment(uid, postId, target, text);
          onChange({ ...comment, body, editedAt: new Date() });
          setMode("view");
        }} />
      ) : (
        <p className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm leading-6">{comment.body}</p>
      )}
      <p className="mt-2 text-xs text-muted-foreground">{comment.createdAt ? dateFormat.format(comment.createdAt) : "Vừa xong"}{comment.editedAt && " · đã sửa"}</p>
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <LikeButton viewer={viewer} target={target} />
        {uid && !blocked && onReply && <button type="button" onClick={onReply} className={actionClass}>Trả lời</button>}
        {own && !blocked && <button type="button" onClick={() => setMode("edit")} className={actionClass}>Sửa</button>}
        {(own || moderator) && <button type="button" onClick={() => void remove()} disabled={busy} className={actionClass}>Xoá</button>}
        {uid && !own && !blocked && <button type="button" onClick={() => { setMessage(""); setMode(mode === "report" ? "view" : "report"); }} className={actionClass}>Báo cáo</button>}
        {uid && moderator && <BlockButton moderatorUid={uid} uid={comment.authorUid} name={comment.authorName} />}
      </div>
      {mode === "report" && uid && (
        <Composer label="Lý do báo cáo" submitLabel="Gửi báo cáo" maxLength={MAX_REPORT_REASON_LENGTH} onCancel={() => setMode("view")} onSubmit={async (reason) => {
          await reportCommunityComment(uid, postId, target, reason);
          setMode("view");
          setMessage("Đã gửi báo cáo.");
        }} />
      )}
      {message && <p role="status" className="mt-2 text-sm text-muted-foreground">{message}</p>}
    </article>
  );
}

function CommentThread({ viewer, comment, onChange }: { viewer: Viewer; comment: CommunityComment; onChange: (next: CommunityComment) => void }) {
  const { postId, uid } = viewer;
  const [replies, setReplies] = useState<CommunityComment[]>();
  const [cursor, setCursor] = useState<CommunityCommentPageCursor>();
  const [error, setError] = useState("");
  const [replying, setReplying] = useState(false);

  async function loadReplies(after?: CommunityCommentPageCursor) {
    try {
      const result = await listCommunityReplies(postId, comment.id, after);
      setReplies((current) => [...(current ?? []), ...result.replies.filter((reply) => !current?.some((item) => item.id === reply.id))]);
      setCursor(result.nextCursor);
      setError("");
    } catch {
      setError("Không thể tải trả lời.");
    }
  }

  useEffect(() => {
    let active = true;
    listCommunityReplies(postId, comment.id).then(
      (result) => {
        if (!active) return;
        setReplies(result.replies);
        setCursor(result.nextCursor);
      },
      () => { if (active) setError("Không thể tải trả lời."); },
    );
    return () => { active = false; };
  }, [postId, comment.id]);

  // A deleted comment is only kept on screen when it still has replies.
  if (comment.deleted && !error && !replies?.length) return null;

  return (
    <div className="space-y-2">
      <CommentCard viewer={viewer} comment={comment} target={{ commentId: comment.id }} onReply={() => setReplying(true)} onChange={onChange} onRemove={() => { setReplying(false); onChange({ ...comment, deleted: true, body: "" }); }} />
      <div className="space-y-2 pl-6">
        {replies?.map((reply) => (
          <CommentCard
            key={reply.id}
            viewer={viewer}
            comment={reply}
            target={{ commentId: comment.id, replyId: reply.id }}
            onChange={(next) => setReplies((current) => current?.map((item) => item.id === next.id ? next : item))}
            onRemove={() => setReplies((current) => current?.filter((item) => item.id !== reply.id))}
          />
        ))}
        {error && <p role="alert" className="text-sm text-danger">{error} <button type="button" onClick={() => void loadReplies(cursor)} className={actionClass}>Thử lại</button></p>}
        {cursor && !error && <button type="button" onClick={() => void loadReplies(cursor)} className={actionClass}>Xem thêm trả lời</button>}
        {replying && uid && !comment.deleted && (
          <Composer label="Viết trả lời" submitLabel="Trả lời" onCancel={() => setReplying(false)} onSubmit={async (text) => {
            const reply = await addCommunityComment(uid, postId, text, comment.id);
            setReplies((current) => [...(current ?? []), reply]);
            setReplying(false);
          }} />
        )}
      </div>
    </div>
  );
}

export default function CommentSection(viewer: Viewer) {
  const { postId, uid, blocked } = viewer;
  const [comments, setComments] = useState<CommunityComment[]>();
  const [cursor, setCursor] = useState<CommunityCommentPageCursor>();
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    listCommunityComments(postId).then(
      (result) => {
        if (!active) return;
        setComments(result.comments);
        setCursor(result.nextCursor);
      },
      () => { if (active) setError("Không thể tải bình luận."); },
    );
    return () => { active = false; };
  }, [postId]);

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const result = await listCommunityComments(postId, cursor);
      setComments((current) => [...(current ?? []), ...result.comments.filter((comment) => !current?.some((item) => item.id === comment.id))]);
      setCursor(result.nextCursor);
    } catch {
      setError("Không thể tải thêm bình luận.");
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-2"><MessageCircle className="size-5 text-primary" /><h2 className="font-display text-xl font-bold">Bình luận</h2></div>
      {!uid ? <p className="mt-4 text-sm text-muted-foreground"><Link href="/login" className="font-semibold text-primary hover:underline">Đăng nhập</Link> để bình luận.</p>
        : !blocked && <Composer label="Chia sẻ nhận xét của bạn…" submitLabel="Gửi bình luận" onSubmit={async (text) => {
          const comment = await addCommunityComment(uid, postId, text);
          setComments((current) => [comment, ...(current ?? [])]);
        }} />}
      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
      <div className="mt-5 space-y-3">
        {!comments && !error && <p role="status" className="text-sm text-muted-foreground">Đang tải bình luận…</p>}
        {comments?.length === 0 && <p className="rounded-xl bg-background p-4 text-sm text-muted-foreground">Chưa có bình luận nào.</p>}
        {comments?.map((comment) => <CommentThread key={comment.id} viewer={viewer} comment={comment} onChange={(next) => setComments((current) => current?.map((item) => item.id === next.id ? next : item))} />)}
      </div>
      {cursor && <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="mt-4 flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-border text-sm font-semibold hover:bg-muted disabled:opacity-60">{loadingMore && <LoaderCircle className="size-4 animate-spin" />}{loadingMore ? "Đang tải…" : "Xem thêm bình luận"}</button>}
    </section>
  );
}
