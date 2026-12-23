"use client";

import Link from "next/link";
import { Navbar } from "@/components/hush/Navbar";
import { Footer } from "@/components/hush/Footer";
import LibraryList from "@/components/library/LibraryList";
import { useAuth } from "@/components/auth/AuthProvider";
import { isFirebaseConfigured } from "@/lib/firebase-client";

function LibraryBody() {
  const { user, firebaseUser, status } = useAuth();
  if (firebaseUser) return <LibraryList key={firebaseUser.uid} uid={firebaseUser.uid} />;

  const panelClass = "rounded-xl border border-border bg-card p-8 text-center sm:p-12";
  if (status === "loading") {
    return <p className={panelClass} role="status">Đang tải tài khoản…</p>;
  }
  if (!isFirebaseConfigured()) {
    return <p className={panelClass}>Thư viện chưa được cấu hình cho môi trường này.</p>;
  }
  if (user) {
    return <p className={panelClass}>Hãy đăng xuất tài khoản cũ rồi đăng nhập bằng Firebase để dùng thư viện.</p>;
  }
  return (
    <div className={panelClass}>
      <h2 className="font-display text-xl font-bold">Đăng nhập để mở thư viện</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Lưu bài cảm âm và mở lại khi đăng nhập trên thiết bị khác.
      </p>
      <Link href="/login" className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90">
        Đăng nhập
      </Link>
    </div>
  );
}

export default function LibraryPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="mx-auto w-full max-w-[1000px] flex-1 px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-3xl font-bold tracking-tight">Thư viện cá nhân</h1>
          <div className="flex flex-wrap gap-2">
            <Link href="/setlists" className="inline-flex min-h-11 items-center rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted">Setlist</Link>
            <Link href="/converter" className="inline-flex min-h-11 items-center rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted">
              Đổi tone bài mới
            </Link>
          </div>
        </div>
        <LibraryBody />
      </main>
      <Footer />
    </div>
  );
}
