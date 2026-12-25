"use client";

import { useActionState, useEffect, useRef, useTransition } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import GoogleButton from "@/components/auth/GoogleButton";
import { loginAction, type AuthFormState } from "@/app/(auth)/actions";
import { fieldError } from "@/lib/form-errors";
import { useAuth } from "@/components/auth/AuthProvider";
import { toast } from "@/store/toastStore";

const INITIAL_STATE: AuthFormState = {};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" isLoading={pending}>
      Đăng nhập
    </Button>
  );
}

export default function LoginForm({ legacy }: { legacy: boolean }) {
  const router = useRouter();
  const { firebaseUser } = useAuth();
  const form = useRef<HTMLFormElement>(null);
  const [resetting, startReset] = useTransition();
  const [state, formAction] = useActionState(legacy ? loginAction : async (_previous: AuthFormState, data: FormData) => {
    const { submitFirebaseCredentials } = await import("@/lib/firebase-auth");
    const result = await submitFirebaseCredentials(data, false);
    if (!result.error && !result.fieldErrors) router.replace("/");
    return result;
  }, INITIAL_STATE);

  useEffect(() => {
    if (!legacy && firebaseUser) router.replace("/");
  }, [firebaseUser, legacy, router]);

  function requestPasswordReset() {
    const input = form.current?.elements.namedItem("email");
    if (!(input instanceof HTMLInputElement) || !input.reportValidity()) return;
    const email = input.value;
    startReset(async () => {
      const { resetFirebasePassword, firebaseAuthMessage } = await import("@/lib/firebase-auth");
      try {
        await resetFirebasePassword(email);
        toast.success("Nếu email có tài khoản, bạn sẽ nhận được hướng dẫn đặt lại mật khẩu");
      } catch (error) {
        toast.error(firebaseAuthMessage(error));
      }
    });
  }

  return (
    <form ref={form} action={formAction} noValidate className="flex flex-col gap-4">
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        placeholder="toneshift@gmail.com"
        required
        error={fieldError(state.fieldErrors, "email")}
      />
      <Input
        label="Mật khẩu"
        name="password"
        type="password"
        autoComplete="current-password"
        placeholder="Nhập mật khẩu"
        required
        error={fieldError(state.fieldErrors, "password")}
      />

      {state.error && <p className="text-sm text-red-700 dark:text-red-300" role="alert">{state.error}</p>}

      <SubmitButton />
      {!legacy && (
        <button type="button" disabled={resetting} onClick={requestPasswordReset} className="self-center text-sm font-medium text-primary hover:underline">
          {resetting ? "Đang gửi…" : "Quên mật khẩu?"}
        </button>
      )}

      <div className="relative text-center text-sm text-muted-foreground my-2">
        <span className="bg-card px-2 relative z-10">hoặc</span>
        <div className="absolute inset-x-0 top-1/2 h-px bg-border -z-0" />
      </div>

      <GoogleButton legacy={legacy} />

      <p className="text-sm text-muted-foreground text-center mt-2">
        Chưa có tài khoản?{" "}
        <Link href={legacy ? "/register?legacy=1" : "/register"} className="text-primary hover:underline font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded">
          Đăng ký
        </Link>
      </p>
    </form>
  );
}
