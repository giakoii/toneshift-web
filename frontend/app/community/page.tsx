import type { Metadata } from "next";
import { Suspense } from "react";
import { Footer } from "@/components/hush/Footer";
import { Navbar } from "@/components/hush/Navbar";
import CommunityFeed from "@/components/community/CommunityFeed";

export const metadata: Metadata = {
  title: "Cộng đồng | ToneShift",
  description: "Khám phá các bài cảm âm được chia sẻ bởi cộng đồng ToneShift.",
};

export default function CommunityPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="mb-8">
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Bài hát từ cộng đồng</h1>
        </div>
        <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Đang tải bài hát cộng đồng…</p>}>
          <CommunityFeed />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
