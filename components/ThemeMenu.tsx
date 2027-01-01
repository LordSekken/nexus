"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Moon, Palette, Sparkles, Sun } from "@/components/icons";

const THEMES = [
  { id: "midnight", label: "Midnight", Icon: Moon },
  { id: "day", label: "Day", Icon: Sun },
  { id: "nebula", label: "Nebula", Icon: Sparkles },
] as const;

export default function ThemeMenu() {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState("midnight");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = document.documentElement.dataset.theme;
    if (t) setTheme(t);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function pick(id: string) {
    document.documentElement.dataset.theme = id;
    try {
      localStorage.setItem("nexus-theme", id);
    } catch {
      /* private mode */
    }
    setTheme(id);
    setOpen(false);
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="rounded p-1.5 text-muted hover:text-primary ring-accent hover-row"
        aria-label="Change theme"
        aria-expanded={open}
      >
        <Palette size={16} />
      </button>
      {open && (
        <div className="absolute bottom-full right-0 z-30 mb-2 w-40 rounded-lg surface-panel shadow-xl border border-divider animate-pop" role="menu">
          {THEMES.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="menuitem"
              onClick={() => pick(id)}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-primary ring-accent hover-row"
            >
              <Icon size={14} className="text-muted" />
              <span className="flex-1">{label}</span>
              {theme === id && <Check size={14} className="text-accent" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
