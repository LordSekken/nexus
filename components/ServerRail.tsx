"use client";

import { Compass, Plus, Search } from "@/components/icons";
import { useApp } from "./AppContext";
import { initials, textOn } from "@/lib/avatar";
import type { Guild } from "@/lib/types";

type Props = {
  activeGuildId: string | null;
  onHome: () => void;
  onSelect: (guildId: string) => void;
};

function Pill({ active, hover }: { active: boolean; hover: boolean }) {
  return (
    <span
      className={`absolute left-0 top-1/2 w-1 -translate-y-1/2 rounded-r-full bg-white transition-all ${
        active ? "h-9 opacity-100" : hover ? "h-4 opacity-80" : "h-2 opacity-0"
      }`}
      aria-hidden
    />
  );
}

export default function ServerRail({ activeGuildId, onHome, onSelect }: Props) {
  const { boot, openModal, openSettings } = useApp();
  const guilds = boot.guilds.filter((g) => boot.myGuildIds.includes(g.id));
  const dmUnread = boot.channels
    .filter((c) => c.guildId === null)
    .reduce((sum, c) => sum + (boot.unreadByChannel[c.id] ?? 0), 0);

  const renderGuild = (g: Guild) => {
    const active = g.id === activeGuildId;
    const unread = boot.channels
      .filter((c) => c.guildId === g.id)
      .reduce((sum, c) => sum + (boot.unreadByChannel[c.id] ?? 0), 0);
    return (
      <div key={g.id} className="group relative flex justify-center">
        <button
          type="button"
          onClick={() => onSelect(g.id)}
          aria-label={`${g.name} server`}
          aria-current={active ? "page" : undefined}
          className={`relative flex h-12 w-12 items-center justify-center rounded-2xl text-base font-semibold transition-all duration-150 hover:rounded-xl ring-accent ${
            active ? "rounded-xl" : ""
          }`}
          style={{ backgroundColor: g.color, color: textOn(g.color) }}
        >
          {g.icon ? g.icon : initials(g.name)}
          {unread > 0 && !active && (
            <span className="absolute -bottom-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--c-dnd)] px-1 text-[10px] font-bold text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
        <Pill active={active} hover={false} />
        <div className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-md surface-float px-2 py-1 text-xs font-medium text-primary opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
          {g.name}
        </div>
      </div>
    );
  };

  return (
    <nav
      className="flex h-full w-[72px] shrink-0 flex-col items-center gap-2 surface-rail py-3 pl-safe"
      aria-label="Servers"
      data-testid="server-rail"
    >
      <div className="group relative flex justify-center">
        <button
          type="button"
          onClick={onHome}
          aria-label="Direct Messages home"
          aria-current={activeGuildId === null ? "page" : undefined}
          className={`relative flex h-12 w-12 items-center justify-center rounded-2xl text-primary transition-all hover:rounded-xl hover-selected ring-accent ${
            activeGuildId === null ? "rounded-xl bg-accent text-white" : "surface-side"
          }`}
        >
          <Compass size={22} />
          {dmUnread > 0 && activeGuildId !== null && (
            <span className="absolute -bottom-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--c-dnd)] px-1 text-[10px] font-bold text-white">
              {dmUnread > 99 ? "99+" : dmUnread}
            </span>
          )}
        </button>
        <Pill active={activeGuildId === null} hover={false} />
      </div>
      <div className="my-0.5 h-0.5 w-8 rounded-full bg-[var(--c-divider)]" aria-hidden />
      <div className="flex w-full flex-1 flex-col items-center gap-2 overflow-y-auto scroll-thin">
        {guilds.map(renderGuild)}
        <button
          type="button"
          onClick={() => openModal({ kind: "create-server" })}
          aria-label="Add a server"
          className="flex h-12 w-12 items-center justify-center rounded-2xl text-[var(--c-online)] transition-all hover:rounded-xl hover-selected ring-accent"
          style={{ background: "var(--c-side)" }}
        >
          <Plus size={22} />
        </button>
        <button
          type="button"
          onClick={() => openModal({ kind: "discover" })}
          aria-label="Explore public servers"
          title="Explore public servers"
          data-testid="open-discover"
          className="flex h-12 w-12 items-center justify-center rounded-2xl text-primary transition-all hover:rounded-xl hover-selected ring-accent"
          style={{ background: "var(--c-side)" }}
        >
          <Search size={20} />
        </button>
        <button
          type="button"
          onClick={() => openSettings({ kind: "user", section: "account" })}
          aria-label="User settings"
          className="mt-auto flex h-12 w-12 items-center justify-center rounded-2xl text-muted transition-all hover:rounded-xl hover-selected hover:text-primary ring-accent"
          style={{ background: "var(--c-side)" }}
        >
          <Compass size={20} />
        </button>
      </div>
    </nav>
  );
}
