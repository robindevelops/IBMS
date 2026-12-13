"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { api, ApiError } from "./client";

/**
 * Tiny data hook. Every successful save calls `refreshAll()`, and every mounted
 * `useApi` reloads, so screens never show stale balances after a payment.
 */
let generation = 0;
const listeners = new Set<() => void>();
export function refreshAll() {
  generation++;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const getGeneration = () => generation;

export interface ApiState<T> {
  data: T | undefined;
  error: ApiError | undefined;
  loading: boolean;
  reload: () => void;
}

export function useApi<T>(path: string | null): ApiState<T> {
  const gen = useSyncExternalStore(subscribe, getGeneration, getGeneration);
  const [local, setLocal] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: T; error?: ApiError } | null>(null);
  const key = `${path}#${gen}#${local}`;

  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    api<T>(path, { signal: ctrl.signal })
      .then((data) => setResult({ key, data }))
      .catch((e: unknown) => {
        if ((e as Error).name === "AbortError") return;
        setResult({ key, error: e instanceof ApiError ? e : new ApiError(0, "ERROR", String(e)) });
      });
    return () => ctrl.abort();
  }, [path, key]);

  const reload = useCallback(() => setLocal((n) => n + 1), []);
  // Keep showing the previous data while a refresh is in flight (no flicker).
  const current = result && result.key.startsWith(`${path}#`) ? result : null;
  return {
    data: current?.data,
    error: current?.key === key ? current.error : undefined,
    loading: !!path && current?.key !== key,
    reload,
  };
}
