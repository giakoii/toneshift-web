"use client";
import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import { LogOut, User as UserIcon, Menu, X, BarChart3 } from "lucide-react";
import { clsx } from "clsx";
import { useAuth } from "@/components/auth/AuthProvider";
import { logoutAction } from "@/app/(auth)/actions";

export function Navbar() {
  const { user, status } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 85);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [mobileMenuOpen]);

  const closeMobileMenu = () => setMobileMenuOpen(false);

  const mobileSheet = (
    <div className="md:hidden fixed inset-x-0 top-[76px] bottom-0 z-40 bg-background overflow-y-auto border-t border-border px-6 py-4 space-y-3">
      <div className="flex flex-col space-y-2">
        <Link
          href="/#features"
          onClick={closeMobileMenu}
          className="px-3 py-2 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-card rounded-lg transition-colors"
        >
          Tính năng
        </Link>
        <Link
          href="/#converter"
          onClick={closeMobileMenu}
          className="px-3 py-2 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-card rounded-lg transition-colors"
        >
          Thử nghiệm
        </Link>
        <Link
          href="/#workflow"
          onClick={closeMobileMenu}
          className="px-3 py-2 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-card rounded-lg transition-colors"
        >
          Hướng dẫn
        </Link>
        <Link
          href="/converter"
          onClick={closeMobileMenu}
          className="px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/10 rounded-lg transition-colors"
        >
          Công cụ chuyển tone
        </Link>
        {user?.role === "ADMIN" && (
          <Link
            href="/admin/analytics"
            onClick={closeMobileMenu}
            className="px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/10 rounded-lg transition-colors flex items-center gap-2"
          >
            <BarChart3 className="w-4 h-4" />
            Thống kê truy cập (Admin)
          </Link>
        )}
      </div>

      {status !== "authenticated" && (
        <div className="pt-2 border-t border-border flex flex-col gap-2">
          <Link
            href="/login"
            onClick={closeMobileMenu}
            className="w-full flex items-center justify-center h-10 rounded-xl border border-border text-foreground text-sm font-semibold hover:bg-card"
          >
            Đăng nhập
          </Link>
          <Link
            href="/register"
            onClick={closeMobileMenu}
            className="w-full flex items-center justify-center h-10 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:brightness-110"
          >
            Đăng ký
          </Link>
        </div>
      )}
    </div>
  );

  return (
    <React.Fragment>
    <nav
      className={clsx(
        "fixed top-0 left-0 right-0 z-50 transition-all duration-300 px-6 md:px-8",
        scrolled || mobileMenuOpen
          ? "bg-background/95 backdrop-blur-md border-b border-border shadow-lg"
          : "bg-background/40 backdrop-blur-sm"
      )}
    >
      <div className="mx-auto max-w-7xl h-[76px] flex items-center justify-between">
        <Link
          href="/"
          onClick={closeMobileMenu}
          className="flex items-center gap-2 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-lg px-1 py-0.5"
          aria-label="ToneShift – Trang chủ"
        >
          <Image src="/logo-icon.svg" alt="" width={28} height={28} className="rounded-lg" priority />
          <span className="font-bold tracking-tight text-xl">ToneShift</span>
        </Link>

        {/* Desktop navigation */}
        <div className="hidden md:flex items-center gap-8 text-sm font-medium text-muted-foreground">
          <Link href="/#features" className="hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded px-1 py-0.5">
            Tính năng
          </Link>
          <Link href="/#converter" className="hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded px-1 py-0.5">
            Thử nghiệm
          </Link>
          <Link href="/#workflow" className="hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded px-1 py-0.5">
            Hướng dẫn
          </Link>
        </div>

        {/* Desktop actions & user state */}
        <div className="hidden md:flex items-center gap-3">
          {status === "loading" ? (
            <div className="h-10 w-10" aria-hidden="true" />
          ) : status === "authenticated" && user ? (
            <div className="flex items-center gap-3">
              <Link
                href="/converter"
                className="inline-flex items-center h-10 px-4 rounded-full bg-primary text-primary-foreground font-semibold text-sm hover:brightness-110 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Chuyển Tone
              </Link>
              <UserMenu name={user.name} image={user.image} role={user.role} />
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <Link
                href="/login"
                className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded px-2 py-1"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center h-10 px-5 rounded-full bg-primary text-primary-foreground font-semibold text-sm hover:brightness-110 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Đăng ký
              </Link>
            </div>
          )}
        </div>

        {/* Mobile menu button */}
        <div className="flex md:hidden items-center gap-2">
          {status === "authenticated" && user && (
            <UserMenu name={user.name} image={user.image} role={user.role} />
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? "Đóng menu" : "Mở menu điều hướng"}
            aria-expanded={mobileMenuOpen}
            className="flex items-center justify-center w-10 h-10 rounded-xl bg-card border border-border text-foreground hover:bg-card/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>
    </nav>
    {mobileMenuOpen ? createPortal(mobileSheet, document.body) : null}
    </React.Fragment>
  );
}

function UserMenu({ name, image, role }: { name: string; image: string | null; role?: string }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 h-10 pl-1 pr-3 rounded-full border border-border hover:bg-card transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt={name} className="w-8 h-8 rounded-full object-cover" />
        ) : (
          <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center">
            <UserIcon className="w-4 h-4 text-primary" />
          </div>
        )}
        <span className="hidden md:inline text-sm font-medium text-foreground max-w-[120px] truncate">
          {name}
        </span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-2 w-48 rounded-xl border border-border bg-card shadow-2xl z-50 py-1">
            {role === "ADMIN" && (
              <Link
                href="/admin/analytics"
                onClick={() => setOpen(false)}
                className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-foreground hover:bg-background/60 transition-colors cursor-pointer text-left focus-visible:outline-none focus-visible:bg-background/80 border-b border-border/50"
              >
                <BarChart3 className="w-4 h-4 text-primary" />
                Thống kê truy cập
              </Link>
            )}
            <form action={logoutAction}>
              <button
                type="submit"
                className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-foreground hover:bg-background/60 transition-colors cursor-pointer text-left focus-visible:outline-none focus-visible:bg-background/80"
              >
                <LogOut className="w-4 h-4" />
                Đăng xuất
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
