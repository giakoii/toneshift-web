import Link from "next/link";
import Image from "next/image";
import { AuroraBackground } from "@/components/hush/AuroraBackground";
import { StarField } from "@/components/hush/StarField";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen flex items-center justify-center overflow-hidden px-4 py-12">
      <div className="fixed inset-0 pointer-events-none -z-10">
        <AuroraBackground />
        <StarField />
      </div>

      <div className="relative w-full max-w-[400px]">
        <Link
          href="/"
          className="flex items-center justify-center gap-2 mb-8 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
        >
          <Image src="/logo-icon.svg" alt="" width={36} height={36} className="rounded-xl" priority />
          <span className="font-bold text-2xl tracking-tight">ToneShift</span>
        </Link>
        <div className="rounded-3xl border border-border bg-card/80 backdrop-blur-xl p-8 shadow-2xl">
          {children}
        </div>
      </div>
    </div>
  );
}
