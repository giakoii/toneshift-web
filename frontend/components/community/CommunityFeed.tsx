"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronRight, LoaderCircle, Search, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import Button from "@/components/ui/Button";
import { formatKeyLabel } from "@/lib/key-spelling";
import {
  COMMUNITY_KEYS,
  COMMUNITY_SEARCH_LIMIT,
  filterCommunityPosts,
  isCommunityModerator,
  listPublishedCommunityPosts,
  loadSearchablePosts,
  type CommunityPost,
  type CommunityPostPageCursor,
  type CommunitySort,
} from "@/lib/community";

const dateFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" });
const fieldClass = "min-h-11 rounded-xl border border-border bg-card px-3 text-sm outline-none ring-primary/30 focus:ring-2";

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
            {post.ratingCount > 0 && <span className="inline-flex items-center gap-1"><Star aria-hidden="true" className="size-4 fill-primary text-primary" />{post.ratingAverage.toFixed(1)} ({post.ratingCount})</span>}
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

function Loading() {
  return <div className="flex min-h-56 items-center justify-center rounded-2xl border border-border bg-card p-8"><span role="status" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Đang tải bài hát cộng đồng…</span></div>;
}

function Failed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p role="alert" className="text-sm text-danger">{message}</p>
      <Button type="button" variant="outline" onClick={onRetry}>Thử lại</Button>
    </div>
  );
}

function PostGrid({ posts }: { posts: CommunityPost[] }) {
  if (posts.length) return <div className="grid gap-4 md:grid-cols-2">{posts.map((post) => <PostCard key={post.id} post={post} />)}</div>;
  return (
    <div className="rounded-2xl border border-border bg-card p-10 text-center">
      <h2 className="font-display text-xl font-bold">Chưa có bài hát phù hợp</h2>
      <p className="mt-2 text-sm text-muted-foreground">Hãy thử từ khóa khác hoặc quay lại sau.</p>
    </div>
  );
}

function PagedPosts({ sort }: { sort: CommunitySort }) {
  const [posts, setPosts] = useState<CommunityPost[]>();
  const [cursor, setCursor] = useState<CommunityPostPageCursor | undefined>();
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    listPublishedCommunityPosts(undefined, sort).then(
      (result) => {
        if (!active) return;
        setPosts(result.posts);
        setCursor(result.nextCursor);
      },
      () => { if (active) setError("Không thể tải cộng đồng."); },
    );
    return () => { active = false; };
  }, [sort, attempt]);

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const result = await listPublishedCommunityPosts(cursor, sort);
      setPosts((current = []) => {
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

  if (!posts) return error ? <Failed message={error} onRetry={() => { setError(""); setAttempt((n) => n + 1); }} /> : <Loading />;
  return (
    <>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <PostGrid posts={posts} />
      {cursor && (
        <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold hover:bg-muted disabled:opacity-60">
          {loadingMore && <LoaderCircle className="size-4 animate-spin" />}
          {loadingMore ? "Đang tải…" : "Xem thêm bài hát"}
        </button>
      )}
    </>
  );
}

/** Stays mounted while the search text changes, so the posts are downloaded once. */
function SearchResults({ text, keyFilter, sort }: { text: string; keyFilter: string; sort: CommunitySort }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof loadSearchablePosts>>>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    loadSearchablePosts().then(
      (next) => { if (active) setResult(next); },
      () => { if (active) setError("Không thể tìm kiếm."); },
    );
    return () => { active = false; };
  }, [attempt]);

  if (!result) return error ? <Failed message={error} onRetry={() => { setError(""); setAttempt((n) => n + 1); }} /> : <Loading />;
  return (
    <>
      {result.truncated && <p className="text-sm text-muted-foreground">Chỉ tìm trong khoảng {COMMUNITY_SEARCH_LIMIT} bài được cập nhật gần nhất.</p>}
      <PostGrid posts={filterCommunityPosts(result.posts, text, keyFilter, sort)} />
    </>
  );
}

export default function CommunityFeed() {
  const { firebaseUser } = useAuth();
  const params = useSearchParams();
  const [text, setText] = useState(() => params.get("q") ?? "");
  const [keyFilter, setKeyFilter] = useState(() => {
    const value = params.get("key") ?? "";
    return COMMUNITY_KEYS.includes(value) ? value : "";
  });
  const [sort, setSort] = useState<CommunitySort>(() => params.get("sort") === "top" ? "top" : "newest");

  function updateUrl(name: "q" | "key" | "sort", value: string) {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(name, value);
    else next.delete(name);
    window.history.replaceState(null, "", next.size ? `?${next}` : window.location.pathname);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-3">
        <label className="relative block min-w-56 flex-1">
          <span className="sr-only">Tìm theo tên bài</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={text} onChange={(event) => { setText(event.target.value); updateUrl("q", event.target.value); }} maxLength={120} placeholder="Tìm theo tên bài…" className={`${fieldClass} w-full pl-10 placeholder:text-muted-foreground`} />
        </label>
        <select aria-label="Lọc theo tone (gốc hoặc đích)" value={keyFilter} onChange={(event) => { setKeyFilter(event.target.value); updateUrl("key", event.target.value); }} className={fieldClass}>
          <option value="">Mọi tone</option>
          {COMMUNITY_KEYS.map((key) => <option key={key} value={key}>{key}</option>)}
        </select>
        <select aria-label="Sắp xếp" value={sort} onChange={(event) => {
          const value = event.target.value === "top" ? "top" : "newest";
          setSort(value);
          updateUrl("sort", value === "top" ? value : "");
        }} className={fieldClass}>
          <option value="newest">Mới nhất</option>
          <option value="top">Điểm cao</option>
        </select>
      </div>
      {firebaseUser && <ModerationLink key={firebaseUser.uid} uid={firebaseUser.uid} />}
      {text.trim() || keyFilter
        ? <SearchResults text={text} keyFilter={keyFilter} sort={sort} />
        : <PagedPosts key={sort} sort={sort} />}
    </div>
  );
}
