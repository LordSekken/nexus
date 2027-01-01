"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

type InviteInfo = {
  invite: { code: string; uses: number; maxUses: number };
  guild: { id: string; name: string; icon: string | null; color: string };
  channel: { id: string; name: string };
};

export default function InvitePage() {
  const params = useParams<{ code: string }>();
  const code = typeof params.code === "string" ? decodeURIComponent(params.code) : "";
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!code) return;
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`/api/invites/${encodeURIComponent(code)}`);
        const data = (await res.json().catch(() => ({}))) as InviteInfo & { error?: string };
        if (!alive) return;
        if (!res.ok) setError(data.error ?? "This invite is not valid");
        else setInfo(data);
      } catch {
        if (alive) setError("Could not reach the server");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [code]);

  const join = async () => {
    setBusy(true);
    setJoinError(null);
    try {
      const res = await fetch(`/api/invites/${encodeURIComponent(code)}`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setJoinError(data.error ?? "Could not join this server");
        return;
      }
      window.location.href = "/";
    } catch {
      setJoinError("Could not reach the server");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center surface-chat px-4 py-8 text-primary" data-testid="invite-page">
      <div className="w-full max-w-[420px] rounded-xl bg-[var(--c-side)] p-6 text-center shadow-2xl">
        {loading && <p className="text-sm text-muted">Checking invite…</p>}

        {!loading && error && (
          <div>
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-input text-2xl">⚠️</div>
            <h1 className="text-lg font-bold text-header">Invite not valid</h1>
            <p className="mt-1 text-sm text-muted" role="alert" data-testid="invite-error">
              {error}
            </p>
            <a href="/" className="mt-5 inline-block rounded bg-accent px-4 py-2 text-sm font-medium text-white">
              Go to Nexus
            </a>
          </div>
        )}

        {!loading && info && (
          <div>
            <div
              className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl text-xl font-bold text-white"
              style={{ backgroundColor: info.guild.color }}
            >
              {info.guild.icon || info.guild.name.slice(0, 2).toUpperCase()}
            </div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">You were invited to join</p>
            <h1 className="mt-1 text-xl font-bold text-header">{info.guild.name}</h1>
            <p className="mt-1 text-sm text-muted">
              You will land in <span className="font-medium text-primary">#{info.channel.name}</span>.
            </p>
            {joinError && (
              <p className="mt-3 rounded bg-danger-soft px-3 py-2 text-sm" role="alert">
                {joinError}
              </p>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void join()}
              data-testid="invite-join"
              className="mt-5 w-full rounded bg-[var(--c-online)] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Joining…" : `Join ${info.guild.name}`}
            </button>
            <p className="mt-3 text-xs text-muted">
              You join as the demo user unless you{" "}
              <a href="/login" className="text-accent hover:underline">
                sign in
              </a>{" "}
              first.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
