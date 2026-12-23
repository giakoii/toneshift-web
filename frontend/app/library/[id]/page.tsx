import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer } from "@/components/hush/Footer";
import { Navbar } from "@/components/hush/Navbar";
import LibrarySongEditor from "@/components/library/LibrarySongEditor";

export const metadata: Metadata = { title: "Bài đã lưu | ToneShift" };

export default async function LibrarySongPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9]{20}$/.test(id)) notFound();

  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-[1200px] px-4 py-6 lg:px-8 lg:py-8">
        <LibrarySongEditor id={id} />
      </main>
      <Footer />
    </>
  );
}
