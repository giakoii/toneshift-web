"use client";

import { useEffect, useId, useRef, useTransition, useCallback } from "react";
import Image from "next/image";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { googleLoginAction } from "@/app/(auth)/actions";
import { firebaseAuthMessage, signInWithFirebaseGoogle } from "@/lib/firebase-auth";
import Button from "@/components/ui/Button";
import { toast } from "@/store/toastStore";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string }) => void;
          }) => void;
          renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
        };
      };
    };
  }
}

export default function GoogleButton({ legacy }: { legacy: boolean }) {
  return legacy ? <LegacyGoogleButton /> : <FirebaseGoogleButton />;
}

function FirebaseGoogleButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    startTransition(async () => {
      try {
        await signInWithFirebaseGoogle();
        router.replace("/");
      } catch (error) {
        const code = error instanceof Error && "code" in error ? error.code : undefined;
        if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
          toast.error(firebaseAuthMessage(error));
        }
      }
    });
  }

  return (
    <Button
      type="button"
      variant="outline"
      className="w-full bg-white hover:bg-neutral-50 dark:bg-card dark:hover:bg-muted"
      isLoading={isPending}
      leftIcon={<Image src="/google-g.png" alt="" width={18} height={18} className="size-[18px] object-contain" />}
      onClick={handleClick}
    >
      Tiếp tục với Google
    </Button>
  );
}

function LegacyGoogleButton() {
  const containerId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isPending, startTransition] = useTransition();

  const renderGoogleButton = useCallback(() => {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId || !window.google || !containerRef.current) return;

    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        startTransition(async () => {
          const result = await googleLoginAction(response.credential);
          if (result?.error) {
            toast.error(result.error);
          }
        });
      },
    });

    window.google.accounts.id.renderButton(containerRef.current, {
      type: "standard",
      theme: "outline",
      size: "large",
      width: 320,
      text: "continue_with",
      locale: "vi",
    });
  }, []);

  useEffect(() => {
    renderGoogleButton();
  }, [renderGoogleButton]);

  return (
    <>
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onLoad={renderGoogleButton}
      />
      <div
        id={containerId}
        ref={containerRef}
        className="flex justify-center min-h-[44px] [color-scheme:light]"
        aria-busy={isPending}
      />
    </>
  );
}
