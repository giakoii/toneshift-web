"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { UserResponse } from "@/types/auth";

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  user: UserResponse | null;
  status: AuthStatus;
  refresh: () => void;
}

const AuthContext = createContext<AuthContextValue>({ user: null, status: "loading", refresh: () => {} });

/**
 * Loads the current user from /api/session in the browser, instead of a Server Component
 * reading the cookie. Reading it in a Server Component would force the whole app into
 * dynamic rendering just to show the Navbar's auth state — see app/api/session/route.ts.
 *
 * Consumers should branch on `status`, not just `user`, so the signed-out UI isn't shown
 * for a frame before the real (possibly signed-in) state arrives.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<UserResponse | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((current) => current + 1), []);

  useEffect(() => {
    let cancelled = false;

    fetch("/api/session", { cache: "no-store" })
      .then((res) => res.json())
      .then((data: { user: UserResponse | null }) => {
        if (cancelled) return;
        setUser(data.user);
        setStatus(data.user ? "authenticated" : "unauthenticated");
      })
      .catch(() => {
        if (cancelled) return;
        setUser(null);
        setStatus("unauthenticated");
      });

    return () => {
      cancelled = true;
    };
  }, [pathname, revision]);

  return <AuthContext.Provider value={{ user, status, refresh }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
