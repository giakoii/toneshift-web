import Link from "next/link";
import Image from "next/image";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen flex items-center justify-center bg-background px-4 py-12">
      <div className="relative w-full max-w-[400px]">
        <Link
          href="/"
          className="flex items-center justify-center gap-2 mb-8 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
        >
          <Image src="/notebook-mark.svg" alt="" width={36} height={36} priority className="dark:brightness-150" />
          <span className="font-display font-bold text-2xl tracking-tight">ToneShift</span>
        </Link>
        <div className="rounded-xl border border-border bg-card p-8 shadow-sm">
          {children}
        </div>
      </div>
    </div>
  );
}
