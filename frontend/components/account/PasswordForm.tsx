"use client";

import { useState, type FormEvent } from "react";
import type { User } from "firebase/auth";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { changeFirebasePassword, changePasswordMessage, validatePasswordChange } from "@/lib/firebase-auth";
import { fieldError } from "@/lib/form-errors";
import type { FieldErrorItem } from "@/types/auth";

export function PasswordForm({ user }: { user: User }) {
  const [isSaving, setIsSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorItem[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("currentPassword") ?? "");
    const newPassword = String(data.get("newPassword") ?? "");
    const errors = validatePasswordChange(currentPassword, newPassword, String(data.get("confirmPassword") ?? ""));
    setFieldErrors(errors);
    setError(null);
    setMessage(null);
    if (errors.length) return;

    setIsSaving(true);
    try {
      await changeFirebasePassword(user, currentPassword, newPassword);
      form.reset();
      setMessage("Đã đổi mật khẩu.");
    } catch (cause) {
      setError(changePasswordMessage(cause));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <h2 className="font-display text-xl font-bold">Đổi mật khẩu</h2>
      <Input label="Mật khẩu hiện tại" name="currentPassword" type="password" autoComplete="current-password" disabled={isSaving} error={fieldError(fieldErrors, "currentPassword")} />
      <Input label="Mật khẩu mới" name="newPassword" type="password" autoComplete="new-password" hint="8 đến 72 ký tự, gồm chữ và số" disabled={isSaving} error={fieldError(fieldErrors, "newPassword")} />
      <Input label="Nhập lại mật khẩu mới" name="confirmPassword" type="password" autoComplete="new-password" disabled={isSaving} error={fieldError(fieldErrors, "confirmPassword")} />
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      {message && <p role="status" className="text-sm text-green-700 dark:text-green-300">{message}</p>}
      <Button type="submit" isLoading={isSaving}>Đổi mật khẩu</Button>
    </form>
  );
}
