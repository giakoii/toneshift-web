import type { Metadata } from "next";
import { Footer } from "@/components/hush/Footer";
import { Navbar } from "@/components/hush/Navbar";
import SheetImporter from "@/components/sheet/SheetImporter";

export const metadata: Metadata = {
  title: "Nhập bản nhạc | ToneShift",
  description: "Nhập MusicXML hoặc bản nhạc scan, kiểm tra nốt và chuyển sang tone bạn muốn.",
};

export default function SheetPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar />
      <main className="flex-1">
        <section className="notebook-paper border-b border-border">
          <div className="mx-auto max-w-[1200px] px-4 py-8 lg:px-8 lg:py-10">
            <h1 className="font-display text-[32px]/[40px] lg:text-[48px]/[56px]">Nhập bản nhạc</h1>
            <p className="mt-2 max-w-prose text-pretty text-sm/6 text-muted-foreground lg:text-base/7">
              Tải bản nhạc lên, kiểm tra nốt theo từng ô nhịp và đổi tone. Xuất tên nốt theo Đô–Rê–Mi hoặc C–D–E.
            </p>
          </div>
        </section>
        <div className="mx-auto w-full max-w-[1200px] px-4 py-6 lg:px-8 lg:py-8">
          <SheetImporter />
        </div>
      </main>
      <Footer />
    </div>
  );
}
