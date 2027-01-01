"use client";

import { useEffect, useState } from "react";
import { Search, X } from "@/components/icons";
import { useApp } from "./AppContext";
import { initials, textOn } from "@/lib/avatar";

type DiscoverGuild = {
  id: string;
  name: string;
  icon: string | null;
  color: string;
  description: string;
  tags: string[];
  memberCount: number;
  joined: boolean;
};

export default function DiscoverModal({ onClose }: { onClose: () => void }) {
  const { refresh, selectGuild, toast } = useApp();
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [guilds, setGuilds] = useState<DiscoverGuild[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set("q", q.trim());
        if (tag) params.set("tag", tag);
        const res = await fetch(`/api/discover?${params.toString()}`);
        const data = (await res.json().catch(() => ({}))) as { guilds?: DiscoverGuild[]; tags?: string[] };
        if (!alive) return;
        setGuilds(data.guilds ?? []);
        setTags(data.tags ?? []);
      } catch {
        if (alive) setGuilds([]);
      } finally {
        if (alive) setLoading(false);
      }
    }, 150);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, tag]);

  const join = async (g: DiscoverGuild) => {
    setBusyId(g.id);
    try {
      const res = await fetch(`/api/discover/${g.id}/join`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string; channel?: { id: string } | null };
      if (!res.ok) {
        toast(data.error ?? "Could not join that server");
        return;
      }
      toast(`Joined ${g.name}`);
      await refresh();
      if (data.channel?.id) selectGuild(g.id);
      onClose();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 max-md:items-end" onClick={onClose}>
      <div
        className="flex max-h-[86vh] w-[min(520px,94vw)] flex-col overflow-hidden rounded-xl surface-float shadow-2xl animate-pop max-md:h-[82vh] max-md:w-full max-md:rounded-b-none max-md:rounded-t-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="Server Discovery"
        data-testid="discover-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center border-b border-[var(--c-divider)] px-4 py-3 pt-safe">
          <h2 className="flex-1 text-base font-semibold text-header">Explore Servers</h2>
          <button type="button" onClick={onClose} aria-label="Close discovery" className="rounded p-1 text-muted hover:text-primary">
            <X size={18} />
          </button>
        </div>

        <div className="border-b border-[var(--c-divider)] px-4 py-3">
          <label className="flex items-center gap-2 rounded bg-input px-3 py-2">
            <Search size={16} className="text-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search public servers"
              aria-label="Search public servers"
              data-testid="discover-search"
              className="w-full bg-transparent text-sm text-primary outline-none placeholder:text-muted"
            />
          </label>
          {tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {tags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTag(tag === t ? "" : t)}
                  aria-pressed={tag === t}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    tag === t ? "bg-accent text-white" : "bg-input text-muted hover:text-primary"
                  }`}
                >
                  #{t}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 scroll-thin">
          {loading && <p className="p-2 text-sm text-muted">Loading…</p>}
          {!loading && guilds.length === 0 && (
            <p className="p-2 text-sm text-muted" data-testid="discover-empty">
              No public servers match. Server owners can list a server in Server Settings → Server Profile.
            </p>
          )}
          {!loading &&
            guilds.map((g) => (
              <div
                key={g.id}
                className="mb-2 rounded-lg surface-side p-3"
                data-testid={`discover-card-${g.id}`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-sm font-bold"
                    style={{ backgroundColor: g.color, color: textOn(g.color) }}
                  >
                    {g.icon || initials(g.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-header">{g.name}</p>
                    <p className="text-xs text-muted">{g.memberCount} members</p>
                  </div>
                  {g.joined ? (
                    <span className="rounded bg-input px-3 py-1.5 text-xs font-medium text-muted">Joined</span>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === g.id}
                      onClick={() => void join(g)}
                      data-testid={`discover-join-${g.id}`}
                      className="rounded bg-[var(--c-online)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {busyId === g.id ? "Joining…" : "Join"}
                    </button>
                  )}
                </div>
                {g.description && <p className="mt-2 text-xs text-muted">{g.description}</p>}
                {g.tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {g.tags.map((t) => (
                      <span key={t} className="rounded-full bg-input px-2 py-0.5 text-[11px] text-muted">
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
