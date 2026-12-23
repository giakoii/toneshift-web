import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Footer } from "@/components/hush/Footer";
import { Navbar } from "@/components/hush/Navbar";
import SetlistAccessGate from "@/components/setlist/SetlistAccessGate";

export const metadata: Metadata = { title: "Setlist | ToneShift", description: "Sắp xếp các bài hát cho buổi biểu diễn." };

export default function SetlistsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="mx-auto w-full max-w-[1000px] flex-1 px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div><h1 className="font-display text-3xl font-bold tracking-tight">Setlist của tôi</h1><p className="mt-2 text-sm text-muted-foreground">Chuẩn bị sẵn thứ tự bài hát cho mỗi buổi diễn.</p></div>
          <Link href="/setlists/new" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90"><Plus aria-hidden="true" className="size-4" /> Tạo setlist</Link>
        </div>
        <SetlistAccessGate mode="list" />
      </main>
      <Footer />
    </div>
  );
}
