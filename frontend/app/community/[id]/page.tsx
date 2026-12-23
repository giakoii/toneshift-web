import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer } from "@/components/hush/Footer";
import { Navbar } from "@/components/hush/Navbar";
import CommunityPostView from "@/components/community/CommunityPostView";

export const metadata: Metadata = { title: "Bài hát cộng đồng | ToneShift" };

export default async function CommunityPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,128}_[A-Za-z0-9]{20}$/.test(id)) notFound();
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        <CommunityPostView postId={id} />
      </main>
      <Footer />
    </div>
  );
}
