import type { Metadata } from "next";

// Setlists are private, so none of these pages belong in search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function SetlistsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
