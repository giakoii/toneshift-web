"use client";

import Link from "next/link";
import { ChevronRight, LoaderCircle, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import Button from "@/components/ui/Button";
import { formatKeyLabel } from "@/lib/key-spelling";
import { isCommunityModerator, listPublishedCommunityPosts, type CommunityPost, type CommunityPostPageCursor } from "@/lib/community";

const dateFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" });

function ModerationLink({ uid }: { uid: string }) {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let active = true;
    isCommunityModerator(uid).then(
      (result) => { if (active) setAllowed(result); },
      () => {},
    );
    return () => { active = false; };
  }, [uid]);
  return allowed ? <Button href="/admin/community" variant="outline">Kiểm duyệt cộng đồng</Button> : null;
}

function PostCard({ post }: { post: CommunityPost }) {
  return (
    <article className="rounded-2xl border border-border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href={`/community/${post.id}`} className="group inline-flex max-w-full items-center gap-2 font-display text-xl font-bold hover:text-primary">
            <span className="truncate">{post.title}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" />
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="rounded-md border border-border bg-background px-2 py-1">{formatKeyLabel(post.fromKey, post.fromMode)}</span>
            <span aria-hidden="true" className="text-primary">→</span>
            <span className="rounded-md border border-border bg-background px-2 py-1">{formatKeyLabel(post.toKey, post.fromMode)}</span>
          </div>
        </div>
      </div>
      <p className="mt-4 line-clamp-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{post.inputText}</p>
      <p className="mt-4 text-xs text-muted-foreground">
        Cập nhật {post.updatedAt ? dateFormat.format(post.updatedAt) : "vừa xong"}
      </p>
    </article>
  );
}

export default function CommunityFeed() {
  const { firebaseUser } = useAuth();
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [cursor, setCursor] = useState<CommunityPostPageCursor | undefined>();
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    listPublishedCommunityPosts().then(
      (result) => {
        if (!active) return;
        setPosts(result.posts);
        setCursor(result.nextCursor);
        setLoading(false);
      },
      () => {
        if (!active) return;
        setError("Không thể tải cộng đồng.");
        setLoading(false);
      },
    );
    return () => { active = false; };
  }, [attempt]);

  const filteredPosts = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase("vi");
    if (!keyword) return posts;
    return posts.filter((post) => [
      post.title, post.fromKey, post.toKey, formatKeyLabel(post.fromKey, post.fromMode), formatKeyLabel(post.toKey, post.fromMode),
    ].join(" ").toLocaleLowerCase("vi").includes(keyword));
  }, [posts, search]);

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const result = await listPublishedCommunityPosts(cursor);
      setPosts((current) => {
        const ids = new Set(current.map((post) => post.id));
        return [...current, ...result.posts.filter((post) => !ids.has(post.id))];
      });
      setCursor(result.nextCursor);
    } catch {
      setError("Không thể tải thêm bài hát.");
    } finally {
      setLoadingMore(false);
    }
  }

  if (loading) {
    return <div className="flex min-h-56 items-center justify-center rounded-2xl border border-border bg-card p-8"><span role="status" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Đang tải bài hát cộng đồng…</span></div>;
  }

  return (
    <div className="space-y-5">
      <label className="relative block">
        <span className="sr-only">Lọc các bài đã tải</span>
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm theo tên bài hoặc tone…" className="min-h-11 w-full rounded-xl border border-border bg-card pl-10 pr-4 text-sm outline-none ring-primary/30 placeholder:text-muted-foreground focus:ring-2" />
      </label>
      {firebaseUser && <ModerationLink key={firebaseUser.uid} uid={firebaseUser.uid} />}
      {error && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-danger">{error}</p>
          {!posts.length && <Button type="button" variant="outline" onClick={() => {
            setError(null);
            setLoading(true);
            setAttempt((n) => n + 1);
          }}>Thử lại</Button>}
        </div>
      )}
      {filteredPosts.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-10 text-center">
          <h2 className="font-display text-xl font-bold">Chưa có bài hát phù hợp</h2>
          <p className="mt-2 text-sm text-muted-foreground">Hãy thử từ khóa khác hoặc quay lại sau.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">{filteredPosts.map((post) => <PostCard key={post.id} post={post} />)}</div>
      )}
      {cursor && (
        <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold hover:bg-muted disabled:opacity-60">
          {loadingMore && <LoaderCircle className="size-4 animate-spin" />}
          {loadingMore ? "Đang tải…" : "Xem thêm bài hát"}
        </button>
      )}
    </div>
  );
}
