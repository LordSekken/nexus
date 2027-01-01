"use client";

import type { Presence } from "@/lib/types";
import { initials, textOn } from "@/lib/avatar";

export function presenceOf(m: { presence?: Presence; online: boolean }): Presence {
  if (m.presence) return m.presence;
  return m.online ? "online" : "offline";
}

export function presenceLabel(p: Presence): string {
  return p === "dnd" ? "Do Not Disturb" : p === "idle" ? "Idle" : p === "online" ? "Online" : "Offline";
}

export const presenceDotClass: Record<Presence, string> = {
  online: "dot-online",
  idle: "dot-idle",
  dnd: "dot-dnd",
  offline: "dot-offline",
};

export function PresenceDot({ presence, size = 10, ring = true }: { presence: Presence; size?: number; ring?: boolean }) {
  return (
    <span
      className={`absolute bottom-0 right-0 rounded-full ${presenceDotClass[presence]} ${ring ? "ring-2 ring-[var(--c-side)]" : ""}`}
      style={{ width: size, height: size }}
      aria-label={presenceLabel(presence)}
    />
  );
}

type AvatarProps = {
  name: string;
  color: string;
  size?: number;
  presence?: Presence;
  bot?: boolean;
  showPresence?: boolean;
  ringColor?: string;
  className?: string;
};

export default function Avatar({
  name,
  color,
  size = 32,
  presence,
  bot,
  showPresence,
  ringColor = "var(--c-side)",
  className = "",
}: AvatarProps) {
  return (
    <div className={`relative shrink-0 ${className}`} style={{ width: size, height: size }}>
      <div
        className={`flex h-full w-full select-none items-center justify-center font-semibold ${bot ? "rounded-2xl" : "rounded-full"}`}
        style={{ backgroundColor: color, color: textOn(color), fontSize: Math.max(10, size * 0.36) }}
        aria-hidden
      >
        {initials(name)}
      </div>
      {showPresence && presence && (
        <span
          className={`absolute bottom-0 right-0 rounded-full ${presenceDotClass[presence]}`}
          style={{ width: Math.max(8, size * 0.3), height: Math.max(8, size * 0.3), boxShadow: `0 0 0 3px ${ringColor}` }}
          aria-label={presenceLabel(presence)}
        />
      )}
    </div>
  );
}
