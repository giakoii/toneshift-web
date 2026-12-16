import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-border bg-background text-sm text-muted-foreground">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-x-6 gap-y-2 px-4 py-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between lg:px-8">
        <p>© 2026 ToneShift</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <Link href="/#workflow" className="rounded hover:text-primary hover:underline">Hướng dẫn sử dụng</Link>
          <Link href="/converter" className="rounded hover:text-primary hover:underline">Công cụ đổi tone</Link>
        </div>
      </div>
    </footer>
  );
}
