"use client";

import Link from "next/link";
import { AlertTriangle, LoaderCircle, Star } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import BlockButton from "@/components/community/BlockButton";
import CommentSection from "@/components/community/CommentSection";
import { formatKeyLabel } from "@/lib/key-spelling";
import {
  deleteCommunityRating,
  getCommunityRating,
  getCommunityRatingSummary,
  getPublishedCommunityPost,
  isCommunityModerator,
  isUserBlocked,
  reportCommunityPost,
  saveCommunityRating,
  type CommunityPost,
  type CommunityRatingSummary,
} from "@/lib/community";
import { transposeText } from "@/lib/transpose";

const dateFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" });

function renderedOutput(post: CommunityPost) {
  try {
    return transposeText(post.inputText, post.fromKey, post.toKey, post.fromMode);
  } catch {
    return post.inputText;
  }
}

function Stars({ value, onSelect, disabled }: { value: number; onSelect?: (score: number) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-1" aria-label={onSelect ? "Chọn số sao" : `${value.toFixed(1)} trên 5 sao`}>
      {[1, 2, 3, 4, 5].map((score) => (
        <button key={score} type="button" disabled={disabled || !onSelect} onClick={() => onSelect?.(score)} aria-label={`${score} sao`} className="rounded p-0.5 text-primary disabled:cursor-default disabled:opacity-100">
          <Star aria-hidden="true" className={`size-5 ${score <= Math.round(value) ? "fill-primary" : ""}`} />
        </button>
      ))}
    </div>
  );
}

export default function CommunityPostView({ postId }: { postId: string }) {
  const { firebaseUser } = useAuth();
  const uid = firebaseUser?.uid ?? null;
  return <LoadedCommunityPost key={`${postId}/${uid ?? "guest"}`} postId={postId} uid={uid} />;
}

function LoadedCommunityPost({ postId, uid }: { postId: string; uid: string | null }) {
  const [post, setPost] = useState<CommunityPost | null>(null);
  const [ratingSummary, setRatingSummary] = useState<CommunityRatingSummary>({ average: 0, count: 0, distribution: [0, 0, 0, 0, 0] });
  const [myRating, setMyRating] = useState(0);
  const [moderator, setModerator] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportText, setReportText] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const requestRef = useRef(0);

  async function load() {
    const requestId = ++requestRef.current;
    const isCurrent = () => requestRef.current === requestId;
    setLoading(true);
    setError(null);
    try {
      const result = await getPublishedCommunityPost(postId);
      if (!isCurrent()) return;
      if (!result) {
        setPost(null);
        setLoading(false);
        return;
      }
      const summary = await getCommunityRatingSummary(postId);
      if (!isCurrent()) return;
      setPost(result);
      setRatingSummary(summary);
      if (uid && uid !== result.ownerUid) {
        const rating = await getCommunityRating(postId, uid);
        if (!isCurrent()) return;
        setMyRating(rating?.score ?? 0);
      } else {
        setMyRating(0);
      }
      if (uid) {
        const [isMod, isBlocked] = await Promise.all([isCommunityModerator(uid), isUserBlocked(uid)]);
        if (isCurrent()) {
          setModerator(isMod);
          setBlocked(isBlocked);
        }
      }
    } catch {
      if (isCurrent()) setError("Không thể tải bài hát cộng đồng. Vui lòng thử lại sau.");
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => { void load().then(() => { if (!active) return; }); }, 0);
    return () => { active = false; requestRef.current += 1; window.clearTimeout(timer); };
    // uid controls only the optional rating/moderator query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId, uid]);

  const outputText = useMemo(() => post ? renderedOutput(post) : "", [post]);

  async function rate(score: number) {
    if (!uid || !post || post.ownerUid === uid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await saveCommunityRating(uid, post.id, score);
      setMyRating(score);
      setRatingSummary(await getCommunityRatingSummary(post.id));
    } catch (reason) {
      setError(reason instanceof Error && !("code" in reason) ? reason.message : "Không thể lưu đánh giá.");
    } finally {
      setBusy(false);
    }
  }

  async function clearRating() {
    if (!uid || !post || !myRating || busy) return;
    setBusy(true);
    try {
      await deleteCommunityRating(uid, post.id);
      setMyRating(0);
      setRatingSummary(await getCommunityRatingSummary(post.id));
    } catch {
      setError("Không thể xóa đánh giá.");
    } finally {
      setBusy(false);
    }
  }

  async function sendReport() {
    if (!uid || !post || !reportText.trim() || busy) return;
    setBusy(true);
    try {
      await reportCommunityPost(uid, post.id, reportText);
      setReportOpen(false);
      setReportText("");
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error && !("code" in reason) ? reason.message : "Không thể gửi báo cáo.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="flex min-h-72 items-center justify-center rounded-2xl border border-border bg-card p-8"><span role="status" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Đang tải bài hát…</span></div>;
  if (!post) return <div className="rounded-2xl border border-border bg-card p-10 text-center"><h1 className="font-display text-2xl font-bold">Bài hát không còn công khai</h1><p className="mt-2 text-sm text-muted-foreground">Bài hát có thể đã được ẩn hoặc rút khỏi cộng đồng.</p><Link href="/community" className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Quay lại cộng đồng</Link></div>;

  const canRate = Boolean(uid && uid !== post.ownerUid && !blocked);
  return (
    <div className="space-y-5">
      <article className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Cộng đồng ToneShift</p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">{post.title}</h1>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span className="rounded-md border border-border bg-background px-2 py-1">{formatKeyLabel(post.fromKey, post.fromMode)}</span>
              <span aria-hidden="true" className="text-primary">→</span>
              <span className="rounded-md border border-border bg-background px-2 py-1">{formatKeyLabel(post.toKey, post.fromMode)}</span>
            </div>
          </div>
          <button type="button" onClick={() => setReportOpen((value) => !value)} disabled={!uid || uid === post.ownerUid || blocked} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm text-muted-foreground hover:border-danger hover:text-danger disabled:cursor-not-allowed disabled:opacity-50"><AlertTriangle className="size-4" />Báo cáo</button>
        </div>
        <div className="mt-7 grid gap-5 lg:grid-cols-2">
          <section><h2 className="text-sm font-semibold text-muted-foreground">Cảm âm gốc</h2><pre className="mt-2 min-h-48 overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-background p-4 font-mono text-sm leading-7">{post.inputText}</pre></section>
          <section><h2 className="text-sm font-semibold text-muted-foreground">Bản đã đổi tone</h2><pre className="mt-2 min-h-48 overflow-auto whitespace-pre-wrap rounded-xl border border-primary/30 bg-primary/5 p-4 font-mono text-sm leading-7">{outputText}</pre></section>
        </div>
        <p className="mt-5 text-xs text-muted-foreground">Cập nhật {post.updatedAt ? dateFormat.format(post.updatedAt) : "vừa xong"}</p>
        {uid && moderator && <p className="mt-3"><BlockButton moderatorUid={uid} uid={post.ownerUid} /></p>}
        {reportOpen && (
          <div className="mt-5 rounded-xl border border-danger/30 bg-danger/5 p-4">
            <label htmlFor="report-reason" className="text-sm font-semibold">Lý do báo cáo</label>
            <textarea id="report-reason" value={reportText} onChange={(event) => setReportText(event.target.value)} maxLength={500} rows={3} placeholder="Nội dung không phù hợp, sai tone…" className="mt-2 w-full rounded-lg border border-border bg-background p-3 text-sm outline-none ring-primary/30 focus:ring-2" />
            <button type="button" onClick={() => void sendReport()} disabled={!reportText.trim() || busy} className="mt-3 min-h-10 rounded-lg bg-danger px-4 text-sm font-semibold text-danger-foreground disabled:opacity-50">Gửi báo cáo</button>
          </div>
        )}
      </article>

      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div><h2 className="font-display text-xl font-bold">Đánh giá</h2><p className="mt-1 text-sm text-muted-foreground">{ratingSummary.count ? `${ratingSummary.average.toFixed(1)}/5 · ${ratingSummary.count} lượt` : "Chưa có đánh giá"}</p></div>
          <Stars value={ratingSummary.average} />
        </div>
        <ul className="mt-4 max-w-sm space-y-1">
          {[5, 4, 3, 2, 1].map((score) => {
            const total = ratingSummary.distribution[score - 1];
            return (
              <li key={score} aria-label={`${score} sao: ${total} lượt`} className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="w-9">{score} sao</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-primary" style={{ width: `${ratingSummary.count ? (total / ratingSummary.count) * 100 : 0}%` }} /></span>
                <span className="w-8 text-right">{total}</span>
              </li>
            );
          })}
        </ul>
        {canRate ? (
          <div className="mt-4 flex flex-wrap items-center gap-3"><span className="text-sm text-muted-foreground">Đánh giá của bạn</span><Stars value={myRating} onSelect={(score) => void rate(score)} disabled={busy} />{myRating > 0 && <button type="button" onClick={() => void clearRating()} disabled={busy} className="text-xs text-muted-foreground underline hover:text-foreground">Xóa đánh giá</button>}</div>
        ) : !uid ? <p className="mt-4 text-sm text-muted-foreground"> <Link href="/login" className="font-semibold text-primary hover:underline">Đăng nhập</Link> để đánh giá bài hát.</p> : !blocked && <p className="mt-4 text-sm text-muted-foreground">Bạn không thể tự đánh giá bài hát của mình.</p>}
        {blocked && <p className="mt-4 text-sm text-danger">Tài khoản của bạn đã bị chặn tương tác trong cộng đồng.</p>}
        {uid && myRating > 0 && blocked && <button type="button" onClick={() => void clearRating()} disabled={busy} className="mt-2 text-xs text-muted-foreground underline">Xóa đánh giá của bạn</button>}
        {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
      </section>

      <CommentSection postId={post.id} postOwnerUid={post.ownerUid} uid={uid} moderator={moderator} blocked={blocked} />
    </div>
  );
}
