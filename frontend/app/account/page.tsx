"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { updateProfile, type User } from "firebase/auth";
import { doc, getDoc, getFirestore, serverTimestamp, setDoc } from "firebase/firestore";
import { Navbar } from "@/components/hush/Navbar";
import { useAuth } from "@/components/auth/AuthProvider";
import { PasswordForm } from "@/components/account/PasswordForm";
import { getFirebaseApp, isFirebaseConfigured } from "@/lib/firebase-client";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";

const MAX_DISPLAY_NAME_LENGTH = 100;

function ProfileForm({ user, onSaved }: { user: User; onSaved: () => void }) {
  const { uid } = user;
  // Captured once so saving the name does not reload the profile.
  const [defaultName] = useState(user.displayName ?? "");
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadProfile() {
      try {
        const db = getFirestore(getFirebaseApp());
        const snapshot = await getDoc(doc(db, "profiles", uid));
        if (cancelled) return;
        const savedName = snapshot.data()?.displayName;
        setDisplayName(typeof savedName === "string" ? savedName : defaultName);
      } catch {
        if (!cancelled) {
          setError("Không thể tải hồ sơ. Vui lòng thử lại sau.");
          setDisplayName(defaultName);
        }
      }
    }

    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, [uid, defaultName]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = displayName?.trim() ?? "";
    if (!trimmedName) {
      setError("Vui lòng nhập tên hiển thị.");
      setMessage(null);
      return;
    }
    if (trimmedName.length > MAX_DISPLAY_NAME_LENGTH) {
      setError(`Tên hiển thị không được dài quá ${MAX_DISPLAY_NAME_LENGTH} ký tự.`);
      setMessage(null);
      return;
    }
    setIsSaving(true);
    setError(null);
    setMessage(null);
    try {
      const db = getFirestore(getFirebaseApp());
      await setDoc(doc(db, "profiles", uid), {
        displayName: trimmedName,
        updatedAt: serverTimestamp(),
      });
      // The navbar reads the Auth name; updateProfile does not fire onAuthStateChanged.
      await updateProfile(user, { displayName: trimmedName });
      onSaved();
      setDisplayName(trimmedName);
      setMessage("Đã lưu tên hiển thị.");
    } catch {
      setError("Không thể lưu hồ sơ. Vui lòng thử lại sau.");
    } finally {
      setIsSaving(false);
    }
  }

  if (displayName === null) {
    return <p role="status" className="text-sm text-muted-foreground">Đang tải hồ sơ…</p>;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <Input
        label="Tên hiển thị"
        name="displayName"
        value={displayName}
        autoComplete="nickname"
        onChange={(event) => setDisplayName(event.target.value)}
        maxLength={MAX_DISPLAY_NAME_LENGTH}
        disabled={isSaving}
      />
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      {message && <p role="status" className="text-sm text-green-700 dark:text-green-300">{message}</p>}
      <Button type="submit" isLoading={isSaving}>Lưu thay đổi</Button>
    </form>
  );
}

export default function AccountPage() {
  const { user, firebaseUser, status, refresh } = useAuth();
  const hasPassword = firebaseUser?.providerData.some(({ providerId }) => providerId === "password");

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-[720px] px-4 py-10 sm:px-6 lg:py-14">
        <div className="mb-8">
          <h1 className="font-display text-3xl font-bold tracking-tight">Hồ sơ của bạn</h1>
        </div>

        <section className="rounded-xl border border-border bg-card p-6 shadow-sm sm:p-8">
          {status === "loading" ? (
            <p role="status" className="text-sm text-muted-foreground">Đang tải tài khoản…</p>
          ) : !isFirebaseConfigured() ? (
            <p role="alert" className="text-sm text-muted-foreground">
              Firebase chưa được cấu hình cho môi trường này.
            </p>
          ) : firebaseUser ? (
            <ProfileForm key={firebaseUser.uid} user={firebaseUser} onSaved={refresh} />
          ) : user ? (
            <p className="text-sm text-muted-foreground">Để dùng hồ sơ Firebase, hãy đăng xuất rồi đăng nhập bằng tài khoản Firebase.</p>
          ) : (
            <Link href="/login" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90">
              Đăng nhập để xem hồ sơ
            </Link>
          )}
        </section>

        {firebaseUser && hasPassword && (
          <section className="mt-6 rounded-xl border border-border bg-card p-6 shadow-sm sm:p-8">
            <PasswordForm key={firebaseUser.uid} user={firebaseUser} />
          </section>
        )}
      </main>
    </div>
  );
}
