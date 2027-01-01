"use client";

import { useState } from "react";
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
  const { boot, openModal, openSettings, saveSettings } = useApp();
  const order = boot.settings.guildOrder ?? [];
  const orderIndex = (id: string) => {
    const i = order.indexOf(id);
    return i === -1 ? 999 : i;
  };
  const guilds = boot.guilds
    .filter((g) => boot.myGuildIds.includes(g.id))
    .sort((a, b) => orderIndex(a.id) - orderIndex(b.id));
  const [dragId, setDragId] = useState<string | null>(null);
  const dmUnread = boot.channels
    .filter((c) => c.guildId === null)
    .reduce((sum, c) => sum + (boot.unreadByChannel[c.id] ?? 0), 0);
  const dmMentions = boot.channels
    .filter((c) => c.guildId === null)
    .reduce((sum, c) => sum + (boot.mentionsByChannel?.[c.id] ?? 0), 0);

  const dropOn = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    const ids = guilds.map((g) => g.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    setDragId(null);
    void saveSettings({ guildOrder: ids });
  };

  const renderGuild = (g: Guild) => {
    const active = g.id === activeGuildId;
    const unread = boot.channels
      .filter((c) => c.guildId === g.id)
      .reduce((sum, c) => sum + (boot.unreadByChannel[c.id] ?? 0), 0);
    const mentions = boot.channels
      .filter((c) => c.guildId === g.id)
      .reduce((sum, c) => sum + (boot.mentionsByChannel?.[c.id] ?? 0), 0);
    return (
      <div
        key={g.id}
        className="group relative flex justify-center"
        onDragOver={(e) => {
          if (dragId) e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          dropOn(g.id);
        }}
      >
        <button
          type="button"
          onClick={() => onSelect(g.id)}
          draggable
          onDragStart={(e) => {
            setDragId(g.id);
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", g.id);
          }}
          onDragEnd={() => setDragId(null)}
          aria-label={`${g.name} server`}
          aria-current={active ? "page" : undefined}
          data-testid={`rail-guild-${g.id}`}
          className={`relative flex h-12 w-12 items-center justify-center rounded-2xl text-base font-semibold transition-all duration-150 hover:rounded-xl ring-accent ${
            active ? "rounded-xl" : ""
          } ${dragId === g.id ? "opacity-50" : ""}`}
          style={{ backgroundColor: g.color, color: textOn(g.color) }}
        >
          {g.icon ? g.icon : initials(g.name)}
          {mentions > 0 && !active && (
            <span
              data-testid={`rail-mentions-${g.id}`}
              title={`${mentions} mention${mentions === 1 ? "" : "s"}`}
              className="absolute -bottom-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--c-dnd)] px-1 text-[10px] font-bold text-white ring-2 ring-[var(--c-rail)]"
            >
              {mentions > 99 ? "99+" : mentions}
            </span>
          )}
          {unread > 0 && mentions === 0 && !active && (
            <span className="absolute -bottom-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#80848e] px-1 text-[10px] font-bold text-white">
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
            <span className={`absolute -bottom-0.5 -right-0.5 flex ${dmMentions > 0 ? "h-5 min-w-5 bg-[var(--c-dnd)]" : "h-4 min-w-4 bg-[#80848e]"} items-center justify-center rounded-full px-1 text-[10px] font-bold text-white`}>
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
