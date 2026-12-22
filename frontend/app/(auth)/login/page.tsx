import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import LoginForm from "@/components/auth/LoginForm";
import { isFirebaseConfigured } from "@/lib/firebase-client";

export const metadata: Metadata = { title: "Đăng nhập · ToneShift" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ legacy?: string }> }) {
  const session = await getSession();
  if (session) {
    redirect("/");
  }

  const firebaseConfigured = isFirebaseConfigured();
  const legacy = !firebaseConfigured || (await searchParams).legacy === "1";
  return (
    <>
      <div className="text-center mb-7">
        <h1 className="font-display text-2xl font-bold tracking-tight mb-1.5">Chào mừng trở lại</h1>
        <p className="text-sm text-muted-foreground">Đăng nhập để tiếp tục chuyển tone bài hát</p>
      </div>
      <LoginForm legacy={legacy} />
      {firebaseConfigured && (
        <p className="mt-4 text-center text-sm">
          <Link href={legacy ? "/login" : "/login?legacy=1"} className="text-primary hover:underline">
            {legacy ? "Đăng nhập bằng tài khoản Firebase" : "Đăng nhập bằng tài khoản ToneShift cũ"}
          </Link>
        </p>
      )}
    </>
  );
}
