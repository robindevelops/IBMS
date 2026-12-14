"use client";

import { Fragment, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { LANG_KEY, setCurrentLanguage, type Lang } from "./core";

/** The choice is kept on each computer or phone. */
const listeners = new Set<() => void>();

function read(): Lang {
  return window.localStorage.getItem(LANG_KEY) === "ur" ? "ur" : "en";
}

export function setLanguage(lang: Lang) {
  window.localStorage.setItem(LANG_KEY, lang);
  listeners.forEach((l) => l());
}

export function useLanguage(): Lang {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      window.addEventListener("storage", cb);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", cb);
      };
    },
    read,
    () => "en",
  );
}

/** Called while drawing, so every tr() below the provider uses the language being drawn. */
function useCurrentLanguage(lang: Lang) {
  setCurrentLanguage(lang);
}

/**
 * Sets the page language and direction, and redraws everything below it when the
 * language changes (screens keep no half-typed state across a language switch).
 */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const lang = useLanguage();
  useCurrentLanguage(lang);
  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang === "ur" ? "ur" : "en";
    html.dir = lang === "ur" ? "rtl" : "ltr";
  }, [lang]);
  return <Fragment key={lang}>{children}</Fragment>;
}
