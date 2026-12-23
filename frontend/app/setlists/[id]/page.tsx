import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer } from "@/components/hush/Footer";
import { Navbar } from "@/components/hush/Navbar";
import SetlistAccessGate from "@/components/setlist/SetlistAccessGate";

export const metadata: Metadata = { title: "Chỉnh sửa setlist | ToneShift" };

export default async function SetlistEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id !== "new" && !/^[A-Za-z0-9_-]{20}$/.test(id)) notFound();
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 lg:px-8 lg:py-8"><SetlistAccessGate mode="editor" id={id} /></main>
      <Footer />
    </div>
  );
}
