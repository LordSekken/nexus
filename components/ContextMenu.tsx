"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export type MenuItem = {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
};

type Props = {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
  header?: ReactNode;
};

export default function ContextMenu({ x, y, items, onClose, header }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  // Opening by long-press on a touch screen: the finger lift sends a synthetic mousedown/touchstart
  // that would immediately close the menu again. Ignore outside presses for a short moment after open.
  const openedAt = useRef(Date.now());
  const safeX = typeof x === "number" && Number.isFinite(x) ? x : Math.round(window.innerWidth / 2);
  const safeY = typeof y === "number" && Number.isFinite(y) ? y : Math.round(window.innerHeight / 2);
  const [pos, setPos] = useState({ left: safeX, top: safeY, ready: false });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(8, Math.min(safeX, vw - w - 8));
    const top = Math.max(8, Math.min(safeY, vh - h - 8));
    setPos({ left, top, ready: true });
  }, [safeX, safeY]);

  useEffect(() => {
    const onDown = (e: MouseEvent | TouchEvent) => {
      const age = Date.now() - openedAt.current;
      if (e.type === "mousedown" && age < 700) return;
      if (age < 350) return;
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="ctx-menu"
      style={{ left: pos.left, top: pos.top, visibility: pos.ready ? "visible" : "hidden" }}
      role="menu"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="ctx-handle" aria-hidden />
      {header}
      {items.map((item, i) => (
        <div key={i} role="presentation">
          {item.dividerBefore && <div className="my-1 h-px" style={{ background: "var(--c-divider)" }} />}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return;
              onClose();
              item.onClick();
            }}
            className={`flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-sm hover-row ring-accent disabled:opacity-40 ${
              item.danger ? "text-danger" : "text-primary"
            }`}
          >
            {item.icon}
            <span className="flex-1">{item.label}</span>
          </button>
        </div>
      ))}
    </div>
  );
}
