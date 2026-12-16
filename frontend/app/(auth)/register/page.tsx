import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import RegisterForm from "@/components/auth/RegisterForm";

export const metadata: Metadata = { title: "Tạo tài khoản · ToneShift" };

export default async function RegisterPage() {
  const session = await getSession();
  if (session) {
    redirect("/");
  }

  return (
    <>
      <div className="text-center mb-7">
        <h1 className="font-display text-2xl font-bold tracking-tight mb-1.5">Tạo tài khoản</h1>
        <p className="text-sm text-muted-foreground">Bắt đầu chuyển tone bài hát miễn phí</p>
      </div>
      <RegisterForm />
    </>
  );
}
