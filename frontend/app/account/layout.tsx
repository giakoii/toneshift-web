import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tài khoản | ToneShift",
  robots: { index: false, follow: false },
};

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return children;
}
