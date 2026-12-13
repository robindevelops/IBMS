"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError, OFFLINE, onUnauthorised } from "./client";
import type { SessionUser } from "./types";

type SessionState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "offline"; message: string }
  | { status: "signed-in"; user: SessionUser };

interface SessionContext {
  session: SessionState;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  retry: () => void;
}

const Ctx = createContext<SessionContext | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    api<{ user: SessionUser }>("/auth/me")
      .then((r) => live && setSession({ status: "signed-in", user: r.user }))
      .catch((e: unknown) => {
        if (!live) return;
        if (e instanceof ApiError && e.code === OFFLINE) setSession({ status: "offline", message: e.message });
        else setSession({ status: "signed-out" });
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  useEffect(() => onUnauthorised(() => setSession({ status: "signed-out" })), []);

  const login = useCallback(async (username: string, password: string) => {
    const r = await api<{ user: SessionUser }>("/auth/login", { method: "POST", body: { username, password } });
    setSession({ status: "signed-in", user: r.user });
  }, []);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      setSession({ status: "signed-out" });
    }
  }, []);

  const retry = useCallback(() => {
    setSession({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  return <Ctx.Provider value={{ session, login, logout, retry }}>{children}</Ctx.Provider>;
}

export function useSession() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}

/** The signed-in user. Only call inside the signed-in part of the app. */
export function useUser(): SessionUser {
  const { session } = useSession();
  if (session.status !== "signed-in") throw new Error("Not signed in");
  return session.user;
}

export function useCan(permission: string): boolean {
  const { session } = useSession();
  return session.status === "signed-in" && session.user.permissions.includes(permission);
}
