"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "@/components/icons";
import { useApp } from "./AppContext";
import { shortTime } from "@/lib/client";
import type { MessageView } from "@/lib/types";

type Hit = MessageView & { channelName: string; authorName: string; authorColor: string; dm?: boolean };

type Props = {
  open: boolean;
  onClose: () => void;
  onJump: (channelId: string, messageId: string) => void;
};

export default function SearchModal({ open, onClose, onJump }: Props) {
  const { boot } = useApp();
  const accessibleChannels = boot.channels.filter((c) => (boot.channelPermissions[c.id]?.length ?? 0) > 0);
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [inChannel, setInChannel] = useState("");
  const [has, setHas] = useState("");
  const [pinned, setPinned] = useState(false);
  const [before, setBefore] = useState("");
  const [after, setAfter] = useState("");
  const [results, setResults] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQ("");
      setFrom("");
      setInChannel("");
      setHas("");
      setPinned(false);
      setBefore("");
      setAfter("");
      setResults([]);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  // Discord-style typed operators in the search box: from:kai in:#general has:image before:2026-01-01
  const parsed = (() => {
    let text = q;
    let f = from;
    let c = inChannel;
    let h = has;
    let b = before;
    let a = after;
    let p = pinned;
    const tokens = q.match(/([a-z]+):(\S+)/gi) ?? [];
    for (const tok of tokens) {
      const idx = tok.indexOf(":");
      const key = tok.slice(0, idx).toLowerCase();
      const val = tok.slice(idx + 1);
      if (key === "from") {
        const m = boot.members.find((x) => x.id === val || x.name.toLowerCase() === val.toLowerCase());
        if (m) {
          f = m.id;
          text = text.replace(tok, "");
        }
      } else if (key === "in") {
        const name = val.replace(/^#/, "").toLowerCase();
        const ch = accessibleChannels.find((x) => x.id === val || x.name.toLowerCase() === name);
        if (ch) {
          c = ch.id;
          text = text.replace(tok, "");
        }
      } else if (key === "has") {
        const hv = val.toLowerCase();
        if (["file", "image", "link", "embed", "reaction"].includes(hv)) {
          h = hv;
          text = text.replace(tok, "");
        }
      } else if (key === "before" || key === "after") {
        if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
          if (key === "before") b = val;
          else a = val;
          text = text.replace(tok, "");
        }
      } else if (key === "pinned") {
        if (val === "true" || val === "1") {
          p = true;
          text = text.replace(tok, "");
        }
      }
    }
    return { text: text.trim(), from: f, inChannel: c, has: h, before: b, after: a, pinned: p };
  })();
  const filterKey = `${parsed.text}|${parsed.from}|${parsed.inChannel}|${parsed.has}|${parsed.before}|${parsed.after}|${parsed.pinned}`;

  useEffect(() => {
    if (!open) return;
    const f = parsed;
    const hasFilter = f.text || f.from || f.inChannel || f.has || f.pinned || f.before || f.after;
    if (!hasFilter) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const t = setTimeout(() => {
      const params = new URLSearchParams();
      if (f.text) params.set("q", f.text);
      if (f.from) params.set("from", f.from);
      if (f.inChannel) params.set("in", f.inChannel);
      if (f.has) params.set("has", f.has);
      if (f.pinned) params.set("pinned", "1");
      if (f.before) params.set("before", new Date(`${f.before}T00:00:00`).toISOString());
      if (f.after) params.set("after", new Date(`${f.after}T23:59:59`).toISOString());
      fetch(`/api/search?${params.toString()}`)
        .then((r) => r.json())
        .then((data: { results?: Hit[] }) => setResults(data.results ?? []))
        .catch(() => setResults([]))
        .finally(() => setLoading(false));
    }, 220);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, filterKey]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/60 pt-[8vh] max-md:items-stretch max-md:pt-0" onClick={onClose}>
      <div
        className="flex max-h-[78vh] w-[min(680px,94vw)] flex-col overflow-hidden rounded-xl surface-float shadow-2xl animate-pop max-md:h-full max-md:max-h-none max-md:w-full max-md:rounded-none"
        role="dialog"
        aria-modal="true"
        aria-label="Search messages"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-[var(--c-divider)] px-4 py-3 pt-safe">
          <Search size={18} className="text-muted" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search messages… (from: in: has: before: after:)"
            data-testid="search-input"
            aria-label="Search text"
            className="flex-1 bg-transparent text-[15px] text-primary outline-none placeholder:text-muted"
          />
          <button type="button" onClick={onClose} aria-label="Close search" className="rounded p-1 text-muted hover:text-primary">
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-[var(--c-divider)] px-4 py-2 text-xs">
          <select aria-label="Filter by author" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded bg-input px-2 py-1.5 text-primary">
            <option value="">From anyone</option>
            {boot.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <select aria-label="Filter by channel" value={inChannel} onChange={(e) => setInChannel(e.target.value)} className="rounded bg-input px-2 py-1.5 text-primary">
            <option value="">In any channel</option>
            {accessibleChannels
              .filter((c) => c.type !== "voice")
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.guildId ? `#${c.name}` : `@${c.name}`}
                </option>
              ))}
          </select>
          <select aria-label="Filter by content" value={has} onChange={(e) => setHas(e.target.value)} className="rounded bg-input px-2 py-1.5 text-primary">
            <option value="">Has anything</option>
            <option value="file">Has file</option>
            <option value="image">Has image</option>
            <option value="link">Has link</option>
            <option value="embed">Has embed</option>
            <option value="reaction">Has reaction</option>
          </select>
          <label className="flex items-center gap-1.5 rounded bg-input px-2 py-1.5 text-primary">
            <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
            Pinned only
          </label>
          <label className="flex items-center gap-1.5 rounded bg-input px-2 py-1.5 text-primary">
            Before
            <input
              type="date"
              aria-label="Before date"
              data-testid="search-before"
              value={before}
              onChange={(e) => setBefore(e.target.value)}
              className="bg-transparent text-primary outline-none"
            />
          </label>
          <label className="flex items-center gap-1.5 rounded bg-input px-2 py-1.5 text-primary">
            After
            <input
              type="date"
              aria-label="After date"
              data-testid="search-after"
              value={after}
              onChange={(e) => setAfter(e.target.value)}
              className="bg-transparent text-primary outline-none"
            />
          </label>
        </div>
        <p className="border-b border-[var(--c-divider)] px-4 py-1.5 text-[11px] text-muted">
          Tip: type <code>from:kai in:#general has:image before:2026-12-31 after:2026-01-01</code> in the box.
        </p>

        <div className="flex-1 overflow-y-auto p-2 scroll-thin">
          {!q.trim() && !from && !inChannel && !has && !pinned && !before && !after && (
            <p className="px-3 py-8 text-center text-sm text-muted">
              Type a word, or pick a filter, to search across channels you can see.
            </p>
          )}
          {loading && (
            <div className="space-y-2 p-2" aria-busy>
              {[64, 80, 56].map((w, i) => (
                <div key={i} className="skeleton h-4" style={{ width: `${w}%` }} />
              ))}
            </div>
          )}
          {!loading && (q.trim() || from || inChannel || has || pinned || before || after) && results.length === 0 && (
            <p className="px-3 py-8 text-center text-sm text-muted">No results found.</p>
          )}
          {!loading &&
            results.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  onJump(r.channelId, r.id);
                  onClose();
                }}
                className="block w-full rounded-lg px-3 py-2 text-left ring-accent hover-row"
              >
                <p className="flex items-baseline gap-2 text-xs">
                  <span className="font-semibold" style={{ color: r.authorColor }}>
                    {r.authorName}
                  </span>
                  <span className="text-muted">
                    {r.dm ? "@" : "#"}
                    {r.channelName}
                  </span>
                  {r.pinned && <span className="text-muted">· pinned</span>}
                  <span className="ml-auto text-muted">{shortTime(r.ts)}</span>
                </p>
                <p className="line-clamp-2 text-sm text-primary">{r.text || "(attachment)"}</p>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
