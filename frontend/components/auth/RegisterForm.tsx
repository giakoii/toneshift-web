"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import GoogleButton from "@/components/auth/GoogleButton";
import { registerAction, type AuthFormState } from "@/app/(auth)/actions";
import { fieldError } from "@/lib/form-errors";

const INITIAL_STATE: AuthFormState = {};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" isLoading={pending}>
      Đăng ký
    </Button>
  );
}

export default function RegisterForm() {
  const [state, formAction] = useActionState(registerAction, INITIAL_STATE);

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <Input
        label="Họ và tên"
        name="name"
        type="text"
        autoComplete="name"
        placeholder="Nguyễn Văn A"
        maxLength={100}
        required
        error={fieldError(state.fieldErrors, "name")}
      />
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
        autoComplete="new-password"
        placeholder="Ít nhất 8 ký tự"
        minLength={8}
        maxLength={72}
        required
        hint="Ít nhất 8 ký tự, có cả chữ và số"
        error={fieldError(state.fieldErrors, "password")}
      />

      {state.error && (
        <p className="text-sm text-red-400" role="alert">
          {state.error}
        </p>
      )}

      <SubmitButton />

      <div className="relative text-center text-sm text-muted-foreground my-2">
        <span className="bg-card px-2 relative z-10">hoặc</span>
        <div className="absolute inset-x-0 top-1/2 h-px bg-border -z-0" />
      </div>

      <GoogleButton />

      <p className="text-sm text-muted-foreground text-center mt-2">
        Đã có tài khoản?{" "}
        <Link href="/login" className="text-primary hover:underline font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded">
          Đăng nhập
        </Link>
      </p>
    </form>
  );
}
