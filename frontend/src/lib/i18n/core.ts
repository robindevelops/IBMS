import { UR, UR_PATTERNS } from "./ur";

/**
 * Two languages: English (the wording the screens are written in) and Urdu.
 * Text is marked with tr("English text"); in Urdu the same key is looked up in ur.ts.
 * Anything not translated yet, and all data (names, items, amounts), shows as it is.
 */
export type Lang = "en" | "ur";
export const LANG_KEY = "ibms.lang";

let current: Lang = "en";

/** Set by the language provider while drawing, so every tr() below it uses that language. */
export function setCurrentLanguage(lang: Lang) {
  current = lang;
}

/** The language being shown right now (pages drawn on the server are always English). */
export function currentLanguage(): Lang {
  return current;
}

function toUrdu(text: string): string {
  const exact = UR[text] ?? UR[text.trim()];
  if (exact !== undefined) return exact;
  for (const [re, make] of UR_PATTERNS) {
    const m = text.match(re);
    if (!m) continue;
    // Keep English pieces (dates, names) in their own order inside the Urdu sentence.
    const kept = m.map((g, i) => (i > 0 && g && /[A-Za-z]/.test(g) ? `\u2068${g}\u2069` : g)) as RegExpMatchArray;
    return make(kept, (piece) => toUrdu(piece.replace(/[\u2068\u2069]/g, "")));
  }
  return text;
}

/**
 * Translate. `vars` fill {name} placeholders: tr("Bill {n} recorded", { n: "26-0001" }).
 * Non-text values pass through untouched, so tr() is safe around anything.
 */
export function tr<T>(text: T, vars?: Record<string, string | number>): T {
  if (typeof text !== "string") return text;
  let out: string = current === "ur" ? toUrdu(text) : text;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  return out as T;
}
