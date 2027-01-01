"use client";

import { useState } from "react";

const inputCls =
  "w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent placeholder:text-muted focus:ring-2";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [loginName, setLoginName] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [need2fa, setNeed2fa] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: loginName, password, totp: totp || undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; twoFactorRequired?: boolean };
      if (res.ok) {
        window.location.href = "/";
        return;
      }
      if (data.twoFactorRequired) {
        setNeed2fa(true);
        setError("Enter the 6-digit code from your authenticator app.");
      } else {
        setError(data.error ?? "Could not sign in");
      }
    } catch {
      setError("Could not reach the server");
    } finally {
      setBusy(false);
    }
  }

  async function submitSignup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, inviteCode }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        window.location.href = "/";
        return;
      }
      setError(data.error ?? "Could not create the account");
    } catch {
      setError("Could not reach the server");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center surface-chat px-4 py-8 text-primary">
      <div className="w-full max-w-[420px] rounded-xl bg-[var(--c-side)] p-6 shadow-2xl">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-lg font-bold text-white">N</div>
          <h1 className="text-xl font-bold text-header">{mode === "login" ? "Welcome back!" : "Create your account"}</h1>
          <p className="mt-1 text-sm text-muted">
            {mode === "login" ? "Sign in to Nexus with your account." : "You need an invite code from a server to sign up."}
          </p>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-input p-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`rounded-md py-1.5 text-sm font-medium ${mode === "login" ? "bg-selected text-header" : "text-muted hover:text-primary"}`}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            onClick={() => {
              setMode("signup");
              setError(null);
            }}
            className={`rounded-md py-1.5 text-sm font-medium ${mode === "signup" ? "bg-selected text-header" : "text-muted hover:text-primary"}`}
          >
            Create account
          </button>
        </div>

        {error && (
          <p className="mb-3 rounded bg-danger-soft px-3 py-2 text-sm" role="alert">
            {error}
          </p>
        )}

        {mode === "login" ? (
          <form onSubmit={submitLogin} className="space-y-3" data-testid="login-form">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Email or name</span>
              <input value={loginName} onChange={(e) => setLoginName(e.target.value)} autoComplete="username" placeholder="you@example.com" className={inputCls} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Password</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className={inputCls} />
            </label>
            {(need2fa || totp) && (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Two-factor code</span>
                <input value={totp} onChange={(e) => setTotp(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" maxLength={6} className={inputCls} />
              </label>
            )}
            <button type="submit" disabled={busy} className="w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-white ring-accent disabled:opacity-60">
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
        ) : (
          <form onSubmit={submitSignup} className="space-y-3" data-testid="signup-form">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Display name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" placeholder="Zac" className={inputCls} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Email</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" className={inputCls} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Password (8+ characters)</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className={inputCls} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Invite code</span>
              <input value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} placeholder="invite code from a server" className={inputCls} />
            </label>
            <button type="submit" disabled={busy} className="w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-white ring-accent disabled:opacity-60">
              {busy ? "Creating account…" : "Create account"}
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={() => {
            window.location.href = "/";
          }}
          className="mt-4 w-full text-center text-xs text-muted hover:text-primary"
        >
          Continue without signing in (demo user)
        </button>
      </div>
    </div>
  );
}
