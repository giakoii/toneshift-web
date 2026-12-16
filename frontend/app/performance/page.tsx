import type { Metadata } from "next";
import PerformanceReader from "@/components/performance/PerformanceReader";

export const metadata: Metadata = {
  title: "Chế độ biểu diễn · ToneShift",
  description: "Đọc hợp âm và lời bài hát trên màn hình lớn với chế độ tự cuộn.",
};

export default function PerformancePage() {
  return <PerformanceReader />;
}
