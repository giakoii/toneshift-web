"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, LibraryBig, ListMusic, LogOut, UserRound } from "lucide-react";
import { useRef, useState } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { ModeratorLink } from "@/components/account/ModeratorLink";
import { useAuth } from "@/components/auth/AuthProvider";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { toast } from "@/store/toastStore";

const navigation = [
  { href: "/", label: "Trang chủ" },
  { href: "/converter", label: "Đổi tone" },
  { href: "/sheet", label: "Đọc sheet" },
  { href: "/performance", label: "Biểu diễn" },
  { href: "/community", label: "Cộng đồng" },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, firebaseUser, status, refresh } = useAuth();
  const accountName = user?.name || firebaseUser?.displayName || firebaseUser?.email;
  const accountImage = user?.image ?? firebaseUser?.photoURL;
  const account = useRef<HTMLDetailsElement>(null);
  // Check moderator access only once the menu has been opened.
  const [menuOpened, setMenuOpened] = useState(false);
  const closeAccount = () => {
    if (account.current) account.current.open = false;
  };

  async function handleLogout() {
    try {
      // The next person on a shared browser must not see this history.
      const { clearHistory } = await import("@/components/converter/converterHistory");
      clearHistory();
      const { signOutFirebase } = await import("@/lib/firebase-auth");
      await Promise.all([signOutFirebase(), logoutAction()]);
    } catch {
      toast.error("Không thể đăng xuất hoàn toàn. Vui lòng thử lại");
    }
    closeAccount();
    refresh();
    router.replace("/");
  }

  return (
    <header className="relative z-10 border-b border-border bg-background">
      <div className="mx-auto flex min-h-[60px] max-w-[1200px] items-center justify-between gap-1 px-3 sm:gap-4 sm:px-4 lg:min-h-[72px] lg:px-8">
        <Link href="/" aria-label="ToneShift – Trang chủ" className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-md lg:gap-2">
          <Image src="/notebook-mark.svg" alt="" width={28} height={28} className="size-5 lg:size-7 dark:brightness-150" />
          <span className="hidden font-display text-[15px] font-bold min-[440px]:inline sm:text-lg lg:text-xl">ToneShift</span>
        </Link>
        <div className="flex min-w-0 items-center gap-1 sm:gap-3 lg:gap-5">
          <nav aria-label="Điều hướng chính" className="flex items-center gap-0.5 sm:gap-3 lg:gap-5">
            {navigation.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                className={`${href === "/" ? "hidden sm:inline-flex" : "inline-flex"} min-h-11 items-center whitespace-nowrap border-b-2 border-transparent px-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:text-primary aria-[current=page]:border-primary aria-[current=page]:text-primary min-[380px]:px-1.5 min-[380px]:text-xs sm:px-2 sm:text-sm`}
              >
                {label}
              </Link>
            ))}
          </nav>
          <details
            ref={account}
            className="relative shrink-0"
            onToggle={(event) => {
              if (event.currentTarget.open) setMenuOpened(true);
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) closeAccount();
            }}
            onKeyDown={(event) => {
              if (event.key !== "Escape" || !event.currentTarget.open) return;
              closeAccount();
              event.currentTarget.querySelector("summary")?.focus();
            }}
          >
            <summary
              className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center gap-2 rounded-lg px-2 text-muted-foreground transition-colors hover:bg-card hover:text-primary [&::-webkit-details-marker]:hidden"
              aria-label={accountName ? `Tài khoản của ${accountName}` : "Tài khoản"}
            >
              {accountImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={accountImage} alt="" className="size-6 rounded-full object-cover" />
              ) : <UserRound size={18} aria-hidden="true" />}
              <span className="hidden max-w-36 truncate text-sm font-semibold md:inline">{accountName ?? "Tài khoản"}</span>
            </summary>
            <div className="absolute right-0 z-20 mt-1 w-48 rounded-lg border border-border bg-background p-1.5 shadow-sm">
              {status === "loading" ? (
                <p role="status" className="px-3 py-2 text-sm text-muted-foreground">Đang tải tài khoản…</p>
              ) : user || firebaseUser ? (
                <>
                  {user?.role === "ADMIN" && (
                    <Link href="/admin/analytics" onClick={closeAccount} className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm hover:bg-card">
                      <BarChart3 size={16} aria-hidden="true" /> Thống kê truy cập
                    </Link>
                  )}
                  {firebaseUser && (
                    <>
                      <Link href="/library" onClick={closeAccount} className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm hover:bg-card">
                        <LibraryBig size={16} aria-hidden="true" /> Thư viện cá nhân
                      </Link>
                      <Link href="/setlists" onClick={closeAccount} className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm hover:bg-card">
                        <ListMusic size={16} aria-hidden="true" /> Setlist
                      </Link>
                      {menuOpened && <ModeratorLink key={firebaseUser.uid} uid={firebaseUser.uid} onClick={closeAccount} />}
                      <Link href="/account" onClick={closeAccount} className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm hover:bg-card">
                        <UserRound size={16} aria-hidden="true" /> Hồ sơ cá nhân
                      </Link>
                    </>
                  )}
                  <form action={handleLogout}>
                    <button type="submit" className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-sm hover:bg-card">
                      <LogOut size={16} aria-hidden="true" /> Đăng xuất
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <Link href="/login" onClick={closeAccount} className="flex min-h-11 items-center rounded-md px-3 text-sm hover:bg-card">Đăng nhập</Link>
                  <Link href="/register" onClick={closeAccount} className="flex min-h-11 items-center rounded-md px-3 text-sm font-semibold text-primary hover:bg-card">Đăng ký</Link>
                </>
              )}
              <ThemeToggle />
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
