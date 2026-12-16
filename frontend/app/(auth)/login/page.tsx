import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import LoginForm from "@/components/auth/LoginForm";

export const metadata: Metadata = { title: "Đăng nhập · ToneShift" };

export default async function LoginPage() {
  const session = await getSession();
  if (session) {
    redirect("/");
  }

  return (
    <>
      <div className="text-center mb-7">
        <h1 className="font-display text-2xl font-bold tracking-tight mb-1.5">Chào mừng trở lại</h1>
        <p className="text-sm text-muted-foreground">Đăng nhập để tiếp tục chuyển tone bài hát</p>
      </div>
      <LoginForm />
    </>
  );
}
