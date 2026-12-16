import type { Metadata } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import Toaster from "@/components/ui/Toaster";
import { AuthProvider } from "@/components/auth/AuthProvider";
import VisitTracker from "@/components/analytics/VisitTracker";

export const metadata: Metadata = {
  title: "ToneShift · Chuyển tone bài hát nhanh và chuẩn xác",
  description: "Dán cảm âm, chọn tone, nhận kết quả ngay. Hỗ trợ đủ 12 tone và ký hiệu Đô Rê Mi.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className="h-full antialiased dark">
      <body className="bg-background text-foreground overflow-x-hidden font-sans relative selection:bg-primary/30">
        <AuthProvider>{children}</AuthProvider>
        <VisitTracker />
        <Toaster />
      </body>
    </html>
  );
}

