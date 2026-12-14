"use client";

import { useState, type ReactNode } from "react";
import { Loader2, LockKeyhole, ServerCrash } from "lucide-react";
import { BrandLockup } from "@/components/brand/brand-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/shared/form-field";
import { errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/api/session";
import { tr } from "@/lib/i18n";
import { LanguageToggle } from "@/components/layout/language-toggle";

/** Shows the app only to a signed-in user; otherwise the login screen (or why the server can't be reached). */
export function SessionGate({ children }: { children: ReactNode }) {
  const { session, retry } = useSession();
  // While the session is being checked (and during prerendering) the app is rendered but
  // hidden, so Next.js can still prerender every page; pages fetch nothing they can show
  // until the API confirms the login.
  if (session.status === "signed-in" || session.status === "loading") {
    const loading = session.status === "loading";
    return (
      <>
        <div className={loading ? "invisible contents" : "contents"} aria-hidden={loading || undefined}>
          {children}
        </div>
        {loading && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-muted/40" aria-busy="true">
            <span className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> {tr("Checking your session…")}</span>
          </div>
        )}
      </>
    );
  }
  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-sm rounded-2xl border bg-card p-6 shadow-sm">
        <div className="mb-6 flex items-start justify-between gap-3">
          <BrandLockup />
          <LanguageToggle className="inline-flex" />
        </div>
        {session.status === "offline" && (
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2 font-medium text-destructive">
              <ServerCrash className="size-4" /> {tr("The record book server isn't running")}
            </div>
            <p className="text-muted-foreground">{tr("Start the IBMS API (see backend/README.md), then try again. Nothing has been lost: records are kept in the database, not in this browser.")}</p>
            <Button onClick={retry} className="w-full">{tr("Try again")}</Button>
          </div>
        )}
        {session.status === "signed-out" && <LoginForm />}
      </div>
    </main>
  );
}

function LoginForm() {
  const { login } = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(errorMessage(err));
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <h1 className="flex items-center gap-2 text-lg font-semibold"><LockKeyhole className="size-4 text-muted-foreground" /> {tr("Sign in")}</h1>
        <p className="text-sm text-muted-foreground">{tr("Ittehad Iron & Hardware Store record book")}</p>
      </div>
      <Field label={tr("Username")} htmlFor="login-user">
        <Input id="login-user" autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} />
      </Field>
      <Field label={tr("Password")} htmlFor="login-pass">
        <Input id="login-pass" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
      <Button type="submit" className="w-full" disabled={busy || !username || !password}>
        {busy && <Loader2 className="animate-spin" />} {tr("Sign in")}
      </Button>
      <p className="text-xs text-muted-foreground">{tr("The first Owner account is created on the server with")} <code className="rounded bg-muted px-1">npm run create-owner</code>.</p>
    </form>
  );
}
