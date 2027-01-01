"use client";

import { useState } from "react";
import {
  AtSign,
  Bell,
  ChevronLeft,
  Hash,
  Menu,
  MessageSquare,
  Pin,
  Search,
  Settings,
  Users,
  Volume2,
} from "@/components/icons";
import { useApp } from "./AppContext";
import type { Channel } from "@/lib/types";

type Props = {
  channel: Channel;
  membersVisible: boolean;
  onToggleMembers: () => void;
  onOpenPins: () => void;
  onOpenSidebar: () => void;
  onOpenSearch: () => void;
  threads: Channel[];
  onOpenThread: (id: string) => void;
};

export default function Header({
  channel,
  membersVisible,
  onToggleMembers,
  onOpenPins,
  onOpenSidebar,
  onOpenSearch,
  threads,
  onOpenThread,
}: Props) {
  const { boot, openSettings, canChannel, toast, refresh } = useApp();
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const unread = boot.notifications.filter((n) => !n.read);
  const isDM = channel.guildId === null;
  const other = isDM
    ? boot.members.find((m) => m.id === (channel.recipientIds ?? []).find((id) => id !== boot.me))
    : null;
  const canEdit = !isDM && (canChannel(channel.id, "MANAGE_CHANNELS") || canChannel(channel.id, "MANAGE_ROLES"));
  const isThread = channel.type === "thread";

  return (
    <header
      className="relative z-20 flex h-12 shrink-0 items-center gap-2 border-b border-[var(--c-divider)] px-3 pt-safe text-primary shadow-sm surface-chat"
      data-testid="chat-header"
    >
      <button
        type="button"
        onClick={onOpenSidebar}
        className="rounded p-1.5 text-muted hover:text-primary ring-accent hover-row md:hidden"
        aria-label="Open channels"
      >
        <Menu size={20} />
      </button>

      {isDM ? (
        other ? (
          <span className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold" style={{ background: other.color, color: "#fff" }}>
            {other.name.slice(0, 1)}
          </span>
        ) : (
          <AtSign size={20} className="text-muted" />
        )
      ) : channel.type === "voice" ? (
        <Volume2 size={20} className="text-muted" />
      ) : isThread ? (
        <MessageSquare size={18} className="text-muted" />
      ) : (
        <Hash size={20} className="text-muted" />
      )}
      <h1 className="truncate text-[15px] font-semibold text-header" data-testid="channel-title">
        {isThread ? channel.name : isDM ? (channel.type === "group-dm" ? channel.name : other?.name ?? channel.name) : channel.name}
      </h1>
      {!isDM && channel.topic && !isThread && (
        <span className="mx-1 h-6 w-px bg-[var(--c-divider)]" aria-hidden />
      )}
      {!isDM && channel.topic && !isThread && (
        <p className="hidden min-w-0 flex-1 truncate text-sm text-muted sm:block">{channel.topic}</p>
      )}

      <div className="ml-auto flex items-center gap-0.5">
        {!isDM && !isThread && channel.type !== "voice" && (
          <>
            <button
              type="button"
              onClick={() => setThreadsOpen((v) => !v)}
              className="relative rounded p-1.5 text-muted hover:text-primary ring-accent hover-row"
              aria-label="Threads"
              title="Threads"
            >
              <MessageSquare size={20} />
              {threads.length > 0 && (
                <span className="absolute -right-0.5 -top-0.5 rounded-full bg-[var(--c-dnd)] px-1 text-[10px] font-bold leading-4 text-white">
                  {threads.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenPins}
              className="rounded p-1.5 text-muted hover:text-primary ring-accent hover-row"
              aria-label="Pinned messages"
              title="Pins"
            >
              <Pin size={20} />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onOpenSearch}
          className="flex items-center gap-2 rounded px-2 py-1.5 text-muted hover:text-primary ring-accent hover-row"
          aria-label="Search messages"
          title="Search"
        >
          <Search size={18} />
          <span className="hidden text-sm lg:inline">Search</span>
        </button>
        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            className="relative rounded p-1.5 text-muted hover:text-primary ring-accent hover-row"
            aria-label="Notifications"
            title="Notifications"
          >
            <Bell size={20} />
            {unread.length > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--c-dnd)] px-1 text-[10px] font-bold text-white">
                {unread.length}
              </span>
            )}
          </button>
          {notifOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setNotifOpen(false)} aria-hidden />
              <div className="absolute right-0 top-full z-40 mt-2 w-80 max-w-[86vw] overflow-hidden rounded-lg surface-float shadow-2xl border border-[var(--c-divider)] animate-pop">
                <div className="flex items-center justify-between border-b border-[var(--c-divider)] px-3 py-2">
                  <span className="text-sm font-semibold text-header">Notifications</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
                      setNotifOpen(false);
                      toast("All notifications marked as read");
                      window.dispatchEvent(new Event("nexus:refresh"));
                    }}
                    className="text-xs text-accent hover:underline ring-accent"
                  >
                    Mark all read
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto p-1 scroll-thin">
                  {boot.notifications.length === 0 && (
                    <p className="px-3 py-6 text-center text-sm text-muted">You're all caught up.</p>
                  )}
                  {boot.notifications.slice(0, 30).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={async () => {
                        await fetch("/api/notifications", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ id: n.id }),
                        });
                        setNotifOpen(false);
                        if (n.channelId) window.dispatchEvent(new CustomEvent("nexus:goto", { detail: n.channelId }));
                      }}
                      className={`block w-full rounded px-2 py-2 text-left text-sm hover-row ring-accent ${n.read ? "opacity-60" : ""}`}
                    >
                      <span className="block text-primary">{n.text}</span>
                      <span className="text-xs text-muted">{n.kind}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
        {!isDM && (
          <button
            type="button"
            onClick={onToggleMembers}
            className={`hidden rounded p-1.5 ring-accent hover-row lg:block ${membersVisible ? "text-primary" : "text-muted hover:text-primary"}`}
            aria-label="Toggle member list"
            aria-pressed={membersVisible}
            title="Member list"
          >
            <Users size={20} />
          </button>
        )}
        {canEdit && (
          <button
            type="button"
            onClick={() =>
              openSettings(
                isThread && channel.parentId
                  ? { kind: "channel", guildId: channel.guildId!, channelId: channel.id, section: "overview" }
                  : { kind: "channel", guildId: channel.guildId!, channelId: channel.id, section: "overview" },
              )
            }
            className="rounded p-1.5 text-muted hover:text-primary ring-accent hover-row"
            aria-label="Channel settings"
            title="Channel settings"
          >
            <Settings size={20} />
          </button>
        )}
      </div>

      {threadsOpen && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setThreadsOpen(false)} aria-hidden />
          <div className="absolute right-3 top-full z-40 mt-2 w-72 max-w-[88vw] overflow-hidden rounded-lg surface-float shadow-2xl border border-[var(--c-divider)] animate-pop">
            <p className="border-b border-[var(--c-divider)] px-3 py-2 text-sm font-semibold text-header">Threads</p>
            <div className="max-h-72 overflow-y-auto p-1 scroll-thin">
              {threads.filter((t) => !t.archived).length === 0 && (
                <p className="px-3 py-5 text-center text-sm text-muted">No threads yet. Right-click a message to start one (on a phone, press and hold a message).</p>
              )}
              {threads.filter((t) => !t.archived).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setThreadsOpen(false);
                    onOpenThread(t.id);
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-sm text-primary hover-row ring-accent"
                >
                  <MessageSquare size={16} className="text-muted" />
                  <span className="flex-1 truncate">{t.name}</span>
                </button>
              ))}
              {threads.some((t) => t.archived) && (
                <>
                  <p className="mt-2 border-t border-[var(--c-divider)] px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted" data-testid="archived-threads-label">
                    Archived
                  </p>
                  {threads.filter((t) => t.archived).map((t) => (
                    <div key={t.id} className="flex items-center gap-1 rounded px-2 py-1.5 text-sm hover-row" data-testid={`archived-thread-${t.id}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setThreadsOpen(false);
                          onOpenThread(t.id);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left text-muted ring-accent"
                      >
                        <MessageSquare size={16} />
                        <span className="flex-1 truncate">{t.name}</span>
                      </button>
                      {canChannel(t.id, "MANAGE_THREADS") && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await fetch(`/api/threads/${t.id}/archive`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ archived: false }),
                            });
                            toast(res.ok ? "Thread unarchived" : "Could not unarchive the thread");
                            if (res.ok) await refresh();
                          }}
                          className="rounded bg-input px-2 py-0.5 text-xs text-primary ring-accent"
                        >
                          Unarchive
                        </button>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        </>
      )}
    </header>
  );
}

export function MobileChannelBack() {
  return <ChevronLeft size={18} />;
}
