"use client";
import { ScrollReveal } from "./ScrollReveal";
import {
  Zap,
  Languages,
  MonitorPlay,
  ListMusic,
  Link2,
  MessageSquare,
} from "lucide-react";

export function ThreePillars() {
  const pillars = [
    {
      icon: Zap,
      title: "Chuyển tone tức thì",
      desc: "Chọn tone mới là có kết quả ngay, đủ 12 tone và cả ký hiệu Đô Rê Mi, không cần tải lại trang.",
    },
    {
      icon: Languages,
      title: "Giữ nguyên lời tiếng Việt",
      desc: "Chỉ đổi hợp âm, không thay đổi lời ca.",
    },
    {
      icon: MonitorPlay,
      title: "Chế độ biểu diễn",
      desc: "Tự động cuộn theo tốc độ bạn chọn và giữ màn hình luôn sáng, để hai tay rảnh cho cây đàn.",
    },
  ];

  const comingSoon = [
    { icon: ListMusic, title: "Setlist cho buổi diễn" },
    { icon: Link2, title: "Chia sẻ bằng một đường link" },
    { icon: MessageSquare, title: "Cộng đồng cảm âm" },
  ];

  return (
    <section className="py-24 md:py-32" id="features">
      <div className="mx-auto max-w-7xl px-6 md:px-8">
        <ScrollReveal>
          <div className="mb-16 md:mb-20 text-center">
            <h2 className="text-[clamp(32px,4vw,56px)] font-bold tracking-[-0.03em]">
              Mọi thứ nhạc công cần, trong một nơi.
            </h2>
          </div>
        </ScrollReveal>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {pillars.map((pillar, i) => (
            <ScrollReveal key={i} delay={(i % 3) * 0.1}>
              <div className="bg-card border border-border p-8 rounded-3xl h-full flex flex-col hover:border-primary/50 transition-colors">
                <div className="h-12 w-12 rounded-2xl bg-primary/10 flex items-center justify-center text-primary mb-6">
                  <pillar.icon className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold mb-3">{pillar.title}</h3>
                <p className="text-muted-foreground font-light leading-[1.7] flex-1">
                  {pillar.desc}
                </p>
              </div>
            </ScrollReveal>
          ))}
        </div>

        <ScrollReveal delay={0.1}>
          <div className="mt-10 pt-8 border-t border-border/60">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-4">
              Sắp ra mắt
            </p>
            <div className="flex flex-wrap gap-3">
              {comingSoon.map((item, i) => (
                <div
                  key={i}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-full border border-border/60 text-muted-foreground text-sm"
                >
                  <item.icon className="w-4 h-4" />
                  {item.title}
                </div>
              ))}
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
