"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import Button from "@/components/ui/Button";
import { getOwnCommunityPost, submitCommunityPost, withdrawCommunityPost } from "@/lib/community";
import { toast } from "@/store/toastStore";

const statusLabels = {
  pending: "Đang chờ duyệt",
  published: "Đã đăng công khai",
  rejected: "Bài chưa được duyệt",
  hidden: "Bài đã được ẩn bởi quản trị viên",
  withdrawn: "Bài đã được rút",
};

export default function SongPublicationActions({ uid, songId }: { uid: string; songId: string }) {
  const [post, setPost] = useState<Awaited<ReturnType<typeof getOwnCommunityPost>>>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    let active = true;
    getOwnCommunityPost(uid, songId).then(
      (result) => { if (active) setPost(result); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [uid, songId, attempt]);

  function changePublication(submit: boolean) {
    startTransition(async () => {
      try {
        if (submit) await submitCommunityPost(uid, songId);
        else await withdrawCommunityPost(uid, songId);
        setPost(await getOwnCommunityPost(uid, songId));
        toast.success(submit ? "Đã gửi bài để duyệt" : "Đã rút bài khỏi cộng đồng");
      } catch {
        toast.error("Không thể cập nhật trạng thái bài. Đang tải lại.");
        setAttempt((n) => n + 1);
      }
    });
  }

  return (
    <section aria-labelledby="song-publication-heading" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <h2 id="song-publication-heading" className="font-display text-lg font-bold">Cộng đồng</h2>
      {failed ? (
        <>
          <p role="alert" className="text-sm">Không thể tải trạng thái bài cộng đồng.</p>
          <Button type="button" variant="outline" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>
            Thử lại
          </Button>
        </>
      ) : post === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">Đang tải trạng thái…</p>
      ) : (
        <>
          {post && <p role="status" className="text-sm font-semibold">{statusLabels[post.status]}</p>}
          {!post || post.status === "rejected" || post.status === "withdrawn" ? (
            <>
              <p className="text-sm text-muted-foreground">Bản đã lưu sẽ xuất hiện công khai sau khi được duyệt.</p>
              <Button type="button" variant="outline" isLoading={pending} onClick={() => changePublication(true)}>Gửi bài lên cộng đồng</Button>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              {post.status === "published" && (
                <Link className="font-semibold text-primary hover:underline" href={`/community/${post.id}`}>Mở bài công khai</Link>
              )}
              {post.status === "hidden" ? (
                <p className="text-sm text-muted-foreground">Quản trị viên đã ẩn bài này nên không thể rút hoặc gửi lại.</p>
              ) : (
                <Button type="button" variant="outline" isLoading={pending} onClick={() => changePublication(false)}>Rút bài</Button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
