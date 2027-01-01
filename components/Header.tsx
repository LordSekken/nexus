"use client";

import { AtSign, Hash, Menu, Search, Users } from "@/components/icons";
import type { Channel } from "@/lib/types";

type Props = {
  channel: Channel;
  membersVisible: boolean;
  onToggleMembers: () => void;
  onOpenSidebar: () => void;
  onOpenSearch: () => void;
};

export default function Header({
  channel,
  membersVisible,
  onToggleMembers,
  onOpenSidebar,
  onOpenSearch,
}: Props) {
  return (
    <header className="z-10 flex h-14 shrink-0 items-center gap-3 border-b border-divider px-4 surface-chat">
      <button
        type="button"
        onClick={onOpenSidebar}
        className="rounded p-1.5 text-muted hover:text-primary ring-accent hover-row md:hidden"
        aria-label="Open channels"
      >
        <Menu size={18} />
      </button>

      {channel.dm ? (
        <AtSign size={18} className="text-muted" />
      ) : (
        <Hash size={18} className="text-muted" />
      )}
      <h1 className="text-sm font-semibold text-primary">{channel.name}</h1>
      {!channel.dm && (
        <p className="hidden truncate border-l border-divider pl-3 text-sm text-muted sm:inline">
          {channel.topic}
        </p>
      )}

      <div className="ml-auto flex items-center gap-1">
        <button
          type="button"
          onClick={onOpenSearch}
          className="flex items-center gap-2 rounded px-2 py-1.5 text-muted ring-accent hover-row"
          aria-label="Search messages"
        >
          <Search size={16} />
          <span className="hidden text-sm md:inline">Search</span>
          <kbd className="hidden rounded border border-divider px-1 text-[10px] text-muted md:inline">
            ⌘K
          </kbd>
        </button>
        <button
          type="button"
          onClick={onToggleMembers}
          className={`rounded p-1.5 ring-accent hover-row ${
            membersVisible ? "text-accent" : "text-muted hover:text-primary"
          }`}
          aria-label="Toggle member list"
          aria-pressed={membersVisible}
        >
          <Users size={18} />
        </button>
      </div>
    </header>
  );
}
