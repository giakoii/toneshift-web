import Link from "next/link";
import Image from "next/image";

export function Footer() {
  return (
    <footer className="bg-background border-t border-border py-12 md:py-16">
      <div className="mx-auto max-w-7xl px-6 md:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 md:gap-12 mb-12">
          <div>
            <div className="flex items-center gap-2 text-foreground mb-4">
              <Image src="/logo-icon.svg" alt="" width={28} height={28} className="rounded-lg" />
              <span className="font-bold tracking-tight text-xl">ToneShift</span>
            </div>
            <p className="text-muted-foreground text-sm max-w-xs leading-relaxed">
              Chuyển tone bài hát, hợp âm, cảm âm nhanh chóng và chuẩn xác.
            </p>
          </div>

          <div className="sm:justify-self-end">
            <h4 className="font-bold text-foreground mb-4">Liên kết</h4>
            <ul className="space-y-3 text-sm text-muted-foreground">
              <li>
                <Link href="/#features" className="hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded">
                  Tính năng
                </Link>
              </li>
              <li>
                <Link href="/converter" className="hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded">
                  Công cụ chuyển đổi
                </Link>
              </li>
              <li>
                <Link href="/#workflow" className="hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded">
                  Hướng dẫn sử dụng
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-8 border-t border-border text-sm text-muted-foreground">
          <p>© 2026 ToneShift. Bảo lưu mọi quyền.</p>
        </div>
      </div>
    </footer>
  );
}
