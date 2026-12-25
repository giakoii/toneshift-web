"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import BlockButton from "@/components/community/BlockButton";
import ReportedComment from "@/components/community/ReportedComment";
import { Footer } from "@/components/hush/Footer";
import { Navbar } from "@/components/hush/Navbar";
import Button from "@/components/ui/Button";
import {
  isCommunityModerator, listBlockedUsers, listCommunityPostsByStatus, listOpenCommunityReports, moderateCommunityPost,
  recomputeRatingTotals, resolveCommunityReport, unblockUser,
  type BlockedUser, type CommunityPost, type CommunityPostPageCursor, type CommunityReport,
} from "@/lib/community";
import { formatKeyLabel } from "@/lib/key-spelling";

const queues = [
  { value: "pending", label: "Chờ duyệt" },
  { value: "published", label: "Đã xuất bản" },
  { value: "reports", label: "Báo cáo mở" },
  { value: "blocked", label: "Người bị chặn" },
] as const;
type Queue = typeof queues[number]["value"];
type Action = Parameters<typeof moderateCommunityPost>[1] | "resolved" | "unblock";
type Page = { entries: (CommunityPost | CommunityReport | BlockedUser)[]; nextCursor?: CommunityPostPageCursor };

async function getPage(queue: Queue, cursor?: CommunityPostPageCursor): Promise<Page> {
  if (queue === "reports") {
    const { reports, nextCursor } = await listOpenCommunityReports(cursor);
    return { entries: reports, nextCursor };
  }
  if (queue === "blocked") {
    const { users, nextCursor } = await listBlockedUsers(cursor);
    return { entries: users, nextCursor };
  }
  const { posts, nextCursor } = await listCommunityPostsByStatus(queue, cursor);
  return { entries: posts, nextCursor };
}

export default function CommunityAdminPage() {
  const { firebaseUser, status } = useAuth();
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="mb-6 font-display text-3xl font-bold">Kiểm duyệt cộng đồng</h1>
        {status === "loading" ? (
          <p role="status">Đang tải tài khoản…</p>
        ) : firebaseUser ? (
          <ModeratorGate key={firebaseUser.uid} uid={firebaseUser.uid} />
        ) : (
          <Link href="/login" className="font-semibold text-primary hover:underline">Đăng nhập để tiếp tục</Link>
        )}
      </main>
      <Footer />
    </div>
  );
}

function ModeratorGate({ uid }: { uid: string }) {
  const [access, setAccess] = useState<"loading" | "allowed" | "denied" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    isCommunityModerator(uid).then(
      (allowed) => { if (active) setAccess(allowed ? "allowed" : "denied"); },
      () => { if (active) setAccess("error"); },
    );
    return () => { active = false; };
  }, [uid, attempt]);

  if (access === "loading") return <p role="status">Đang kiểm tra quyền kiểm duyệt…</p>;
  if (access === "denied") return <h2 className="font-display text-xl font-bold">Bạn không có quyền truy cập</h2>;
  if (access === "error") return (
    <div className="space-y-3">
      <p role="alert">Không thể kiểm tra quyền kiểm duyệt.</p>
      <Button type="button" onClick={() => {
        setAccess("loading");
        setAttempt((n) => n + 1);
      }}>Thử lại</Button>
    </div>
  );
  return <ModerationConsole uid={uid} />;
}

function RatingBackfill() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function run() {
    setBusy(true);
    setMessage("");
    try {
      setMessage(`Đã cập nhật điểm cho ${await recomputeRatingTotals()} bài.`);
    } catch {
      setMessage("Không thể tính lại điểm. Vui lòng chạy lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" isLoading={busy} onClick={() => void run()}>Tính lại điểm đánh giá</Button>
      {message && <p role="status" className="text-sm">{message}</p>}
    </div>
  );
}

function ModerationConsole({ uid }: { uid: string }) {
  const [queue, setQueue] = useState<Queue>("pending");
  return (
    <div className="space-y-5">
      <nav aria-label="Hàng đợi kiểm duyệt" className="flex flex-wrap gap-2">
        {queues.map(({ value, label }) => (
          <Button key={value} type="button" aria-pressed={queue === value}
            variant={queue === value ? "primary" : "outline"} onClick={() => setQueue(value)}>
            {label}
          </Button>
        ))}
      </nav>
      <ModerationQueue key={queue} queue={queue} uid={uid} />
      <RatingBackfill />
    </div>
  );
}

function ModerationQueue({ queue, uid }: { queue: Queue; uid: string }) {
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    getPage(queue).then(
      (next) => { if (active) setPage(next); },
      () => { if (active) setError("Không thể tải hàng đợi kiểm duyệt."); },
    );
    return () => { active = false; };
  }, [queue, attempt]);

  function loadMore() {
    if (!page?.nextCursor || busy) return;
    const cursor = page.nextCursor;
    setError("");
    startTransition(async () => {
      try {
        const next = await getPage(queue, cursor);
        setPage((current) => {
          const items = new Map(current?.entries.map((entry) => [entry.id, entry]));
          for (const entry of next.entries) items.set(entry.id, entry);
          return { entries: [...items.values()], nextCursor: next.nextCursor };
        });
      } catch {
        setError("Không thể tải thêm. Vui lòng thử lại.");
      }
    });
  }

  function act(id: string, status: Action) {
    if (busy) return;
    setError("");
    startTransition(async () => {
      try {
        if (status === "resolved") await resolveCommunityReport(id);
        else if (status === "unblock") await unblockUser(id);
        else await moderateCommunityPost(id, status);
        setPage((current) => current && {
          ...current, entries: current.entries.filter((entry) => entry.id !== id),
        });
      } catch {
        setError("Không thể cập nhật. Hãy tải lại hàng đợi trước khi thử lại.");
      }
    });
  }

  return (
    <section aria-busy={busy} className="space-y-3">
      {error && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-danger">{error}</p>
          <Button type="button" variant="outline" onClick={() => {
            setPage(undefined);
            setError("");
            setAttempt((n) => n + 1);
          }}>Tải lại</Button>
        </div>
      )}
      {!page && !error && <p role="status">Đang tải hàng đợi…</p>}
      {page && page.entries.length === 0 && <p>Hàng đợi hiện trống.</p>}
      {page?.entries.map((entry) => "blockedBy" in entry ? (
        <article key={entry.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
          <div className="min-w-0">
            <p className="font-semibold wrap-anywhere">{entry.name ?? "Không rõ tên"}</p>
            <p className="text-xs text-muted-foreground wrap-anywhere">{entry.id}</p>
          </div>
          <Button type="button" variant="outline" disabled={busy} onClick={() => act(entry.id, "unblock")}>Bỏ chặn</Button>
        </article>
      ) : "reason" in entry ? (
        <article key={entry.id} className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-border bg-card p-4">
          <div className="min-w-0">
            <Link href={`/community/${entry.postId}`} className="font-semibold text-primary hover:underline">Mở bài bị báo cáo</Link>
            <p className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm">{entry.reason}</p>
            {entry.commentBody && (
              <div className="mt-3 text-sm">
                <p className="text-xs font-semibold text-muted-foreground">Nội dung lúc bị báo cáo</p>
                <p className="whitespace-pre-wrap wrap-anywhere">{entry.commentBody}</p>
              </div>
            )}
            {entry.commentId && <ReportedComment moderatorUid={uid} postId={entry.postId} commentId={entry.commentId} replyId={entry.replyId} />}
          </div>
          <Button type="button" variant="outline" disabled={busy} onClick={() => act(entry.id, "resolved")}>Đã xử lý</Button>
        </article>
      ) : (
        <article key={entry.id} className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <h2 className="wrap-anywhere font-display text-xl font-bold">{entry.title}</h2>
            <div className="flex flex-wrap gap-2">
              {queue === "pending" ? (
                <>
                  <Button type="button" disabled={busy} onClick={() => act(entry.id, "published")}>Duyệt</Button>
                  <Button type="button" variant="outline" disabled={busy} onClick={() => act(entry.id, "rejected")}>Từ chối</Button>
                </>
              ) : (
                <>
                  <Button href={`/community/${entry.id}`} variant="outline">Mở bài</Button>
                  <Button type="button" variant="outline" disabled={busy} onClick={() => act(entry.id, "hidden")}>Ẩn bài</Button>
                </>
              )}
            </div>
          </div>
          <BlockButton moderatorUid={uid} uid={entry.ownerUid} />
          <details>
            <summary className="cursor-pointer rounded text-sm font-semibold text-primary">Xem toàn bộ cảm âm</summary>
            <p className="mt-2 text-sm text-muted-foreground">
              {formatKeyLabel(entry.fromKey, entry.fromMode)} → {formatKeyLabel(entry.toKey, entry.fromMode)}
            </p>
            <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap wrap-anywhere rounded-lg bg-background p-3 text-sm">
              {entry.inputText}
            </pre>
          </details>
        </article>
      ))}
      {page?.nextCursor && <Button type="button" variant="outline" isLoading={busy} onClick={loadMore}>Tải thêm</Button>}
    </section>
  );
}
