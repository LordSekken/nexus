"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "@/components/icons";
import type { Message } from "@/lib/types";

type SearchHit = Message & {
  channelName: string;
  authorName: string;
  authorColor: string;
  dm?: boolean;
};

type Props = {
  open: boolean;
  onClose: () => void;
  onJump: (channelId: string) => void;
};

function shortTime(ts: string): string {
  const d = new Date(ts);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export default function SearchModal({ open, onClose, onJump }: Props) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQ("");
      setResults([]);
      // Autofocus after the mount frame so the transition doesn't swallow it
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    const query = q.trim();
    if (!query) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(query)}`)
        .then((r) => r.json())
        .then((data: { results: SearchHit[] }) => setResults(data.results))
        .catch(() => setResults([]))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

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
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-[12vh]" onClick={onClose}>
      <div
        className="flex max-h-[70vh] w-[min(560px,92vw)] flex-col rounded-xl surface-panel shadow-2xl animate-pop"
        role="dialog"
        aria-modal="true"
        aria-label="Search messages"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-divider px-4 py-3">
          <Search size={16} className="text-muted" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search messages…"
            aria-label="Search messages"
            className="flex-1 bg-transparent text-sm text-primary outline-none placeholder:text-muted"
          />
          <kbd className="rounded border border-divider px-1.5 text-[10px] text-muted">ESC</kbd>
        </div>

        <div className="overflow-y-auto p-2 scroll-thin">
          {!q.trim() && (
            <p className="px-3 py-6 text-center text-sm text-muted">
              Search across all channels
            </p>
          )}

          {loading && (
            <div className="space-y-2 p-2" aria-busy>
              {[64, 80, 56].map((w, i) => (
                <div key={i} className="skeleton h-4" style={{ width: `${w}%` }} />
              ))}
            </div>
          )}

          {!loading && q.trim() && results.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted">
              No results for “{q.trim()}”
            </p>
          )}

          {!loading &&
            results.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  onJump(r.channelId);
                  onClose();
                }}
                className="block w-full rounded-lg px-3 py-2 text-left ring-accent hover-row"
              >
                <p className="flex items-baseline gap-2 text-xs">
                  <span className="font-medium text-accent">
                    {r.dm ? "@" : "#"}
                    {r.channelName}
                  </span>
                  <span className="text-muted">{r.authorName}</span>
                  <span className="ml-auto text-muted">{shortTime(r.ts)}</span>
                </p>
                <p className="truncate text-sm text-primary">{r.text}</p>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
