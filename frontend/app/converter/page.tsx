import { Metadata } from "next";
import { Navbar } from "@/components/hush/Navbar";
import { Footer } from "@/components/hush/Footer";
import ConverterPanel from "@/components/converter/ConverterPanel";

export const metadata: Metadata = {
  title: "Đổi tone cảm âm | ToneShift",
  description: "Đổi tone hợp âm và lời bài hát, xem kết quả ngay khi chỉnh.",
};

export default function ConverterPage() {
  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-[1200px] px-4 py-6 lg:px-8 lg:py-8">
        <ConverterPanel />
      </main>
      <Footer />
    </>
  );
}
