import Link from "next/link";
import { ArrowRight, BookOpen, ClipboardPaste, SlidersHorizontal } from "lucide-react";
import { Navbar } from "@/components/hush/Navbar";
import { Footer } from "@/components/hush/Footer";
import { CinematicConverter } from "@/components/hush/CinematicConverter";

const steps = [
  {
    icon: ClipboardPaste,
    title: "Dán hợp âm",
    description: "Dán lời bài hát kèm hợp âm từ ghi chú cá nhân hoặc dùng bản mẫu có sẵn.",
  },
  {
    icon: SlidersHorizontal,
    title: "Chọn giọng mới",
    description: "Chọn giọng cần chuyển sang. ToneShift tự nhận diện tone gốc khi đủ dữ liệu.",
  },
  {
    icon: BookOpen,
    title: "Chép hoặc biểu diễn",
    description: "Sao chép bản mới, tải xuống hoặc mở chế độ biểu diễn để dễ đọc khi đàn hát.",
  },
];

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar />
      <main className="flex-1">
        <section id="features" className="notebook-paper">
          <div className="mx-auto grid max-w-[1200px] items-center gap-6 px-4 py-8 lg:grid-cols-2 lg:gap-8 lg:px-8 lg:py-12">
            <div className="flex min-w-0 flex-col items-start gap-4 lg:gap-6">
              <h1 className="text-balance font-display text-[32px]/[40px] font-bold tracking-[-0.025em] lg:text-[48px]/[56px]">
                Đổi tone bài hát theo giọng của bạn
              </h1>
              <p className="max-w-prose text-pretty text-base/6 text-muted-foreground lg:text-lg/7">
                Sổ tay hợp âm dành cho người chơi nhạc. Dán bản nhạc, chọn giọng mới và thấy hợp âm đổi tức thì.
              </p>
              <Link
                href="/converter"
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary px-6 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-[#8a3822] dark:hover:bg-[#f7ae96] sm:w-auto lg:px-8"
              >
                Đổi tone ngay <ArrowRight size={20} aria-hidden="true" />
              </Link>
            </div>
            <CinematicConverter />
          </div>
        </section>
        <section id="workflow" className="border-t border-border bg-card">
          <div className="mx-auto max-w-[1200px] px-4 py-8 lg:px-8 lg:py-12">
            <h2 className="mb-4 font-display text-2xl/8 lg:mb-6">Ba bước đổi giọng nhanh</h2>
            <ol className="grid gap-4 md:grid-cols-3 lg:gap-6">
              {steps.map(({ icon: Icon, title, description }, index) => (
                <li key={title} className="rounded-xl border border-border bg-background p-4 lg:p-6">
                  <h3 className="mb-1 flex items-center gap-2 text-base/6 font-semibold tracking-normal lg:mb-2">
                    <Icon className="shrink-0 text-primary" size={21} aria-hidden="true" />
                    {index + 1}. {title}
                  </h3>
                  <p className="text-pretty text-sm/6 text-muted-foreground lg:text-base/6">{description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
