import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SharedSongViewer from "@/components/library/SharedSongViewer";
import { Navbar } from "@/components/hush/Navbar";

export const metadata: Metadata = {
  title: "Cảm âm được chia sẻ | ToneShift",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function SharedSongPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[0-9a-f]{32}$/.test(code)) notFound();
  return (
    <>
      <div className="print:hidden"><Navbar /></div>
      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 print:max-w-none print:p-0">
        <SharedSongViewer code={code} />
      </main>
    </>
  );
}
