import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SetlistAccessGate from "@/components/setlist/SetlistAccessGate";

export const metadata: Metadata = { title: "Biểu diễn setlist | ToneShift", robots: { index: false, follow: false } };

export default async function SetlistPlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{20}$/.test(id)) notFound();
  return <SetlistAccessGate mode="player" id={id} />;
}
