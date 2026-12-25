import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SharedSongViewer from "@/components/library/SharedSongViewer";
import { Navbar } from "@/components/hush/Navbar";
import { fetchSharedTitle, isShareCode } from "@/lib/shared-meta";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const songTitle = await fetchSharedTitle(code, {
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  });
  const title = songTitle ? `${songTitle} | ToneShift` : "Cảm âm được chia sẻ | ToneShift";
  return {
    title,
    // openGraph ở trang con thay hẳn bản ở layout gốc nên phải khai báo lại.
    openGraph: { type: "website", siteName: "ToneShift", locale: "vi_VN", title },
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

export default async function SharedSongPage({ params }: Props) {
  const { code } = await params;
  if (!isShareCode(code)) notFound();
  return (
    <>
      <div className="print:hidden"><Navbar /></div>
      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 print:max-w-none print:p-0">
        <SharedSongViewer code={code} />
      </main>
    </>
  );
}
