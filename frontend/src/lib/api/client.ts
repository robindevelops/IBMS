/**
 * Client for the IBMS API. The browser calls same-origin `/api/...`; Next.js forwards
 * it to the API server (see next.config.ts), so the session cookie stays first-party.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

/** Raised when the API server can't be reached at all (not running, network down). */
export const OFFLINE = "API_UNREACHABLE";

type Listener = () => void;
const unauthorisedListeners = new Set<Listener>();
/** The session provider subscribes so any 401 sends the user back to the login screen. */
export function onUnauthorised(l: Listener) {
  unauthorisedListeners.add(l);
  return () => {
    unauthorisedListeners.delete(l);
  };
}

export async function api<T>(path: string, init: { method?: "GET" | "POST" | "PATCH"; body?: unknown; idempotencyKey?: string; signal?: AbortSignal } = {}): Promise<T> {
  const method = init.method ?? "GET";
  // Every state-changing call is sent as JSON (even with no fields): the API refuses
  // anything else, which blocks cross-site form posts.
  const sendsBody = init.body !== undefined || method !== "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (sendsBody) headers["Content-Type"] = "application/json";
  if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: sendsBody ? JSON.stringify(init.body ?? {}) : undefined,
      credentials: "same-origin",
      cache: "no-store",
      signal: init.signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, OFFLINE, "Can't reach the IBMS server. Check that it is running.");
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // A proxy error page (API down) is HTML, not JSON.
    throw new ApiError(res.status, res.status >= 500 ? OFFLINE : "BAD_RESPONSE", res.status >= 500 ? "Can't reach the IBMS server. Check that it is running." : "Unexpected response from the server");
  }
  if (!res.ok) {
    const body = (data ?? {}) as { code?: string; message?: string; details?: unknown };
    if (res.status === 401 && !path.startsWith("/auth/login")) unauthorisedListeners.forEach((l) => l());
    throw new ApiError(res.status, body.code ?? "ERROR", body.message ?? `Request failed (${res.status})`, body.details);
  }
  return data as T;
}

/** Plain-language message for an error from `api()`. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === "VALIDATION_FAILED" && Array.isArray(e.details) && e.details.length) {
      const first = e.details[0] as { message?: string };
      return first.message ?? e.message;
    }
    return e.message;
  }
  return "Something went wrong. Nothing was saved.";
}
