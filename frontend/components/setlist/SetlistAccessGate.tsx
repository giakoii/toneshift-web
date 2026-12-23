"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth/AuthProvider";
import { isFirebaseConfigured } from "@/lib/firebase-client";
import SetlistEditor from "@/components/setlist/SetlistEditor";
import SetlistList from "@/components/setlist/SetlistList";
import SetlistPlayer from "@/components/setlist/SetlistPlayer";

export default function SetlistAccessGate({ mode, id }: { mode: "list" | "editor" | "player"; id?: string }) {
  const { user, firebaseUser, status } = useAuth();
  if (status === "loading") return <p role="status" className="rounded-xl border border-border bg-card p-8 text-sm text-muted-foreground">Đang tải tài khoản…</p>;
  if (!isFirebaseConfigured()) return <p className="rounded-xl border border-border bg-card p-8 text-sm text-muted-foreground">Setlist chưa được cấu hình cho môi trường này.</p>;
  if (!firebaseUser) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center sm:p-12">
        <h2 className="font-display text-xl font-bold">Đăng nhập để dùng setlist</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">Tạo danh sách bài hát riêng và mở nhanh khi biểu diễn.</p>
        {user ? <p className="mt-5 text-sm text-muted-foreground">Hãy đăng xuất tài khoản cũ rồi đăng nhập bằng Firebase.</p> : <Link href="/login" className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90">Đăng nhập</Link>}
      </div>
    );
  }
  if (mode === "list") return <SetlistList key={firebaseUser.uid} uid={firebaseUser.uid} />;
  if (mode === "editor") return <SetlistEditor key={`${firebaseUser.uid}/${id ?? "new"}`} uid={firebaseUser.uid} id={id ?? "new"} />;
  return <SetlistPlayer key={`${firebaseUser.uid}/${id ?? ""}`} uid={firebaseUser.uid} id={id ?? ""} />;
}
