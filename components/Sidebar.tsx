"use client";

import { AtSign, Hash } from "@/components/icons";
import type { Channel, Member } from "@/lib/types";
import ThemeMenu from "./ThemeMenu";
import { initials, textOn } from "@/lib/avatar";

type Props = {
  channels: Channel[];
  members: Member[];
  meId: string;
  activeId: string;
  onSelect: (channelId: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
};

export default function Sidebar({
  channels,
  members,
  meId,
  activeId,
  onSelect,
  mobileOpen,
  onCloseMobile,
}: Props) {
  const online = members.filter((m) => m.online).length;
  const me = members.find((m) => m.id === meId);
  const textChannels = channels.filter((c) => !c.dm);
  const dms = channels.filter((c) => c.dm);

  const row = (c: Channel) => {
    const active = c.id === activeId;
    return (
      <button
        key={c.id}
        type="button"
        onClick={() => onSelect(c.id)}
        className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left ring-accent ${
          active ? "bg-hover" : "hover-row"
        }`}
        aria-current={active ? "page" : undefined}
      >
        {c.dm ? (
          <AtSign size={16} className="text-muted" />
        ) : (
          <Hash size={16} className="text-muted" />
        )}
        <span
          className={`flex-1 truncate text-sm ${
            active ? "font-medium text-primary" : "text-muted"
          }`}
        >
          {c.name}
        </span>
        {c.unread > 0 && !active && (
          <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-5 tabular-nums">
            {c.unread}
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
          onClick={onCloseMobile}
          aria-hidden
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col surface-side transition-transform duration-200 md:static md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Channels"
      >
        <div className="flex items-center gap-2 px-4 pb-3 pt-4">
          <span
            className="h-3 w-3 rounded-full bg-accent"
            style={{ background: "linear-gradient(135deg, #6b8afd, #a78bfa)" }}
            aria-hidden
          />
          <span className="text-base font-semibold text-primary">Nexus</span>
          <span className="ml-auto text-xs text-muted">
            {online} online · {textChannels.length} channels
          </span>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 scroll-thin">
          {textChannels.map(row)}
          {dms.length > 0 && (
            <p className="px-2 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-muted">
              Direct Messages
            </p>
          )}
          {dms.map(row)}
        </nav>

        <div className="m-2 flex items-center gap-2 rounded-lg surface-panel p-2">
          {me ? (
            <div className="relative">
              <div
                className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold"
                style={{ backgroundColor: me.color, color: textOn(me.color) }}
                aria-hidden
              >
                {initials(me.name)}
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full dot-online ring-2 ring-[var(--c-side)]" />
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-primary">You</p>
            <p className="text-xs text-muted">Online</p>
          </div>
          <ThemeMenu />
        </div>
      </aside>
    </>
  );
}
