"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { User } from "firebase/auth";
import { getFirebaseApp, isFirebaseConfigured } from "@/lib/firebase-client";
import type { UserResponse } from "@/types/auth";

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  user: UserResponse | null;
  firebaseUser: User | null;
  status: AuthStatus;
  refresh: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  firebaseUser: null,
  status: "loading",
  refresh: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [legacyUser, setLegacyUser] = useState<UserResponse | null | undefined>(undefined);
  const [firebaseAccount, setFirebaseAccount] = useState<User | null | undefined>(
    () => isFirebaseConfigured() ? undefined : null,
  );
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((current) => current + 1), []);

  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    import("firebase/auth")
      .then(({ getAuth, onAuthStateChanged }) => {
        if (active) {
          unsubscribe = onAuthStateChanged(getAuth(getFirebaseApp()), setFirebaseAccount);
        }
      })
      .catch(() => {
        if (active) setFirebaseAccount(null);
      });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  // Keep Spring's server session and admin privileges scoped to the legacy user.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/session", { cache: "no-store", signal: controller.signal })
      .then((res) => res.ok ? res.json() : { user: null })
      .then((data: { user: UserResponse | null }) => {
        if (!controller.signal.aborted) setLegacyUser(data.user);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLegacyUser(null);
      });
    return () => controller.abort();
  }, [pathname, revision]);

  const firebaseUser = legacyUser === null ? firebaseAccount ?? null : null;
  let status: AuthStatus = "loading";
  if (legacyUser || firebaseUser) status = "authenticated";
  else if (legacyUser === null && firebaseAccount === null) status = "unauthenticated";

  return (
    <AuthContext.Provider value={{ user: legacyUser ?? null, firebaseUser, status, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
