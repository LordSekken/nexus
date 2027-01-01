"use client";

import { Fragment, useState , useRef } from "react";
import type { DragEvent } from "react";
import {
  AtSign,
  Bell,
  ChevronDown,
  ChevronRight,
  Hash,
  Headphones,
  MessageSquare,
  Mic,
  MicOff,
  MoreVertical,
  Plus,
  Settings,
  UserPlus,
  Users,
  Volume2,
  X,
} from "@/components/icons";
import { useApp } from "./AppContext";
import type { MenuItem } from "./ContextMenu";
import Avatar, { presenceOf, presenceLabel } from "./Avatar";
import type { Channel, Presence } from "@/lib/types";

type Props = {
  activeChannelId: string;
  onSelectChannel: (id: string) => void;
  onCloseMobile?: () => void;
};

export default function Sidebar({ activeChannelId, onSelectChannel, onCloseMobile }: Props) {
  const { boot, selectGuild, openModal, openSettings, openMenu, openProfile, saveSettings, toast, voice } = useApp();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dragChannel, setDragChannel] = useState<string | null>(null);
  const { refresh } = useApp();
  const longPressAt = useRef(0);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function startLongPress(fn: () => void) {
    cancelLongPress();
    longPressTimer.current = setTimeout(() => {
      longPressAt.current = Date.now();
      fn();
    }, 550);
  }
  function cancelLongPress() {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }

  async function setOverride(channelId: string, mode: "all" | "mentions" | "none") {
    try {
      const res = await fetch(`/api/channels/${channelId}/override`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (res.ok) {
        toast(mode === "none" ? "Channel muted" : mode === "mentions" ? "Only @mentions will notify you" : "All messages notify you");
        await refresh();
      } else toast("Could not change notifications");
    } catch {
      toast("Network error");
    }
  }

  function overrideItems(c: Channel): MenuItem[] {
    const cur = boot.settings.channelOverrides?.[c.id] ?? "all";
    return [
      { label: `${cur === "all" ? "✓ " : ""}All messages`, onClick: () => void setOverride(c.id, "all") },
      { label: `${cur === "mentions" ? "✓ " : ""}Only @mentions`, onClick: () => void setOverride(c.id, "mentions") },
      { label: `${cur === "none" ? "✓ " : ""}Mute channel (none)`, onClick: () => void setOverride(c.id, "none") },
    ];
  }

  function channelSiblings(c: Channel): Channel[] {
    return boot.channels
      .filter((x) => x.guildId === c.guildId && x.type !== "thread" && (x.categoryId ?? null) === (c.categoryId ?? null))
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  }

  async function moveChannel(c: Channel, dir: -1 | 1) {
    if (!c.guildId) return;
    const sibs = channelSiblings(c);
    const i = sibs.findIndex((x) => x.id === c.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= sibs.length) return;
    const ids = sibs.map((x) => x.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    const res = await fetch(`/api/guilds/${c.guildId}/channel-order`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channelIds: ids }),
    });
    if (res.ok) await refresh();
    else toast("Could not move the channel");
  }

  async function setServerMode(guildId: string, mode: "all" | "mentions" | "none") {
    try {
      const res = await fetch(`/api/guilds/${guildId}/notify`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (res.ok) {
        toast(mode === "none" ? "Server muted" : mode === "mentions" ? "Only @mentions will notify you from this server" : "All messages notify you from this server");
        await refresh();
      } else toast("Could not change notifications");
    } catch {
      toast("Network error");
    }
  }

  function serverOverrideItems(guildId: string): MenuItem[] {
    const cur = boot.settings.serverOverrides?.[guildId] ?? "all";
    return [
      { label: `${cur === "all" ? "✓ " : ""}All messages (server)`, onClick: () => void setServerMode(guildId, "all") },
      { label: `${cur === "mentions" ? "✓ " : ""}Only @mentions (server)`, onClick: () => void setServerMode(guildId, "mentions") },
      { label: `${cur === "none" ? "✓ " : ""}Mute server (none)`, onClick: () => void setServerMode(guildId, "none") },
    ];
  }

  function openDmMenu(c: Channel, x: number, y: number) {
    const items: MenuItem[] = [
      ...overrideItems(c),
      {
        label: "Close DM",
        dividerBefore: true,
        onClick: async () => {
          const res = await fetch("/api/dm/close", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ channelId: c.id }),
          });
          if (res.ok) {
            toast("DM closed. A new message will open it again.");
            if (c.id === activeChannelId) selectGuild(null);
            await refresh();
          } else toast("Could not close the DM");
        },
      },
    ];
    openMenu({ x, y, items });
  }
  const muted = voice.muted;
  const deafened = voice.deafened;
  const me = boot.members.find((m) => m.id === boot.me);
  const activeChannel = boot.channels.find((c) => c.id === activeChannelId);
  const activeGuild = activeChannel?.guildId ? boot.guilds.find((g) => g.id === activeChannel.guildId) : null;
  const guildId = activeGuild?.id ?? boot.myGuildIds[0] ?? null;
  const guild = boot.guilds.find((g) => g.id === guildId) ?? null;
  const isHome = !activeChannel || activeChannel.guildId === null;

  const canGuild = (perm: string) => !!guildId && (boot.guildPermissions[guildId] ?? []).includes(perm);
  const canSee = (c: Channel) => (boot.channelPermissions[c.id]?.length ?? 0) > 0;

  const textIcon = (c: Channel) => {
    if (c.type === "voice" || c.type === "stage") return <Volume2 size={18} className="shrink-0 text-muted" />;
    if (c.type === "forum") return <MessageSquare size={17} className="shrink-0 text-muted" />;
    if (c.type === "thread") return <MessageSquare size={16} className="shrink-0 text-muted" />;
    if (c.guildId === null) return null;
    return <Hash size={18} className="shrink-0 text-muted" />;
  };

  const dropChannelOn = async (target: Channel, categoryId: string | null, siblings: Channel[]) => {
    if (!dragChannel || dragChannel === target.id || !guildId) return;
    const ids = siblings.map((s) => s.id);
    const from = ids.indexOf(dragChannel);
    const to = ids.indexOf(target.id);
    setDragChannel(null);
    if (from < 0 || to < 0) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    const res = await fetch("`/api/guilds/${guildId}/channel-order`", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoryId, ids }),
    });
    if (!res.ok) toast("You need Manage Channels to reorder channels");
    await refresh();
  };

  const dragProps = (c: Channel, categoryId: string | null, siblings: Channel[]) => {
    const canManage = c.guildId ? canGuild("MANAGE_CHANNELS") : false;
    if (!canManage || c.type === "thread") return {};
    return {
      draggable: true,
      onDragStart: (e: DragEvent<HTMLButtonElement>) => {
        setDragChannel(c.id);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", c.id);
      },
      onDragEnd: () => setDragChannel(null),
      onDragOver: (e: DragEvent<HTMLButtonElement>) => {
        if (dragChannel) e.preventDefault();
      },
      onDrop: (e: DragEvent<HTMLButtonElement>) => {
        e.preventDefault();
        void dropChannelOn(c, categoryId, siblings);
      },
    };
  };

  const channelRow = (c: Channel, indent = false, categoryId: string | null = null, siblings: Channel[] = []) => {
    const active = c.id === activeChannelId;
    const unread = boot.unreadByChannel[c.id] ?? 0;
    const mentions = boot.mentionsByChannel?.[c.id] ?? 0;
    const inVoice = c.type === "voice" || c.type === "stage" ? voice.rooms[c.id] ?? [] : [];
    return (
      <Fragment key={c.id}>
        <button
          type="button"
          {...dragProps(c, categoryId, siblings)}
          onClick={() => {
            if (Date.now() - longPressAt.current < 700) return;
            onSelectChannel(c.id);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            openChannelMenu(c, e.clientX, e.clientY);
          }}
          onTouchStart={(e) => {
            const t = e.touches[0];
            startLongPress(() => openChannelMenu(c, t.clientX, t.clientY));
          }}
          onTouchEnd={cancelLongPress}
          onTouchMove={cancelLongPress}
          onTouchCancel={cancelLongPress}
          aria-current={active ? "page" : undefined}
          aria-label={`${c.type === "voice" ? "Voice" : c.type === "stage" ? "Stage" : c.type === "forum" ? "Forum" : c.type === "thread" ? "Thread" : "Text"} channel ${c.name}`}
          data-channel-id={c.id}
          className={`group flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-[15px] ring-accent ${
            active ? "bg-selected text-header" : "text-muted hover-row hover:text-primary"
          } ${indent ? "pl-8" : ""} ${unread > 0 && !active ? "font-medium text-header" : ""}`}
        >
          {textIcon(c)}
          <span className="min-w-0 flex-1 truncate">{c.name}</span>
          {(c.type === "voice" || c.type === "stage") && inVoice.length > 0 && (
            <span className="rounded-full bg-[var(--c-side)] px-1.5 text-[11px] font-semibold text-muted tabular-nums" aria-label={`${inVoice.length} in voice`}>
              {inVoice.length}
            </span>
          )}
          {unread > 0 && !active && (
            <span
              title={mentions > 0 ? `${mentions} mention${mentions === 1 ? "" : "s"}` : `${unread} unread`}
              className={`rounded-full px-1.5 text-[11px] font-semibold leading-5 text-white tabular-nums ${
                mentions > 0 ? "bg-[var(--c-dnd)]" : "bg-[#80848e]"
              }`}
            >
              {mentions > 0 ? (mentions > 99 ? "99+" : mentions) : unread > 99 ? "99+" : unread}
            </span>
          )}
          <span
            role="button"
            tabIndex={-1}
            aria-label={`More options for ${c.name}`}
            onClick={(e) => {
              e.stopPropagation();
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              openChannelMenu(c, rect.left, rect.bottom);
            }}
            className="hidden rounded p-0.5 text-muted hover:text-primary group-hover:inline"
          >
            <MoreVertical size={14} />
          </span>
        </button>
        {inVoice.map((p) => {
          const m = boot.members.find((x) => x.id === p.userId);
          if (!m) return null;
          return (
            <button
              key={`${c.id}-${p.userId}`}
              type="button"
              onClick={() => onSelectChannel(c.id)}
              data-testid={`voice-member-${p.userId}`}
              className="flex w-full items-center gap-2 rounded py-0.5 pl-8 pr-2 text-left text-[13px] text-muted hover:text-primary ring-accent"
            >
              <Avatar name={m.name} color={m.color} size={20} presence={presenceOf(m)} bot={m.bot} />
              <span className="min-w-0 flex-1 truncate">{m.name}</span>
              {p.screen && <span className="text-[10px] font-semibold text-[var(--c-online)]">LIVE</span>}
              {(p.muted || p.deafened) && <MicOff size={13} className="shrink-0 text-[var(--c-dnd)]" />}
            </button>
          );
        })}
      </Fragment>
    );
  };

  function openChannelMenu(c: Channel, x: number, y: number) {
    const items: MenuItem[] = [
      {
        label: "Copy Channel Link",
        onClick: () => {
          void navigator.clipboard?.writeText(`${window.location.origin}/#${c.id}`).catch(() => {});
          toast(`Copied link to #${c.name}`);
        },
      },
    ];
    if (c.type !== "thread") items.push(...overrideItems(c));
    if (c.guildId && c.type !== "thread") {
      const sibs = channelSiblings(c);
      const idx = sibs.findIndex((x) => x.id === c.id);
      if (canGuild("MANAGE_CHANNELS") && idx > 0) items.push({ label: "Move Up", dividerBefore: false, onClick: () => void moveChannel(c, -1) });
      if (canGuild("MANAGE_CHANNELS") && idx >= 0 && idx < sibs.length - 1) items.push({ label: "Move Down", onClick: () => void moveChannel(c, 1) });
    }
    if (c.guildId) {
      items.push({
        label: "Invite People",
        onClick: () => openModal({ kind: "invite", guildId: c.guildId!, channelId: c.id }),
      });
      if (canGuild("MANAGE_CHANNELS") || (boot.channelPermissions[c.id] ?? []).includes("MANAGE_CHANNELS")) {
        items.push(
          { label: "Edit Channel", onClick: () => openSettings({ kind: "channel", guildId: c.guildId!, channelId: c.id, section: "overview" }) },
          { label: "Permissions", onClick: () => openSettings({ kind: "channel", guildId: c.guildId!, channelId: c.id, section: "permissions" }) },
        );
      }
    }
    openMenu({ x, y, items });
  }

  function openGuildMenu(x: number, y: number) {
    if (!guild) return;
    const items: MenuItem[] = [
      ...serverOverrideItems(guild.id),
      { label: "Invite People", dividerBefore: true, onClick: () => openModal({ kind: "invite", guildId: guild.id, channelId: activeChannel?.guildId ? activeChannel.id : undefined }) },
      {
        label: "Server Settings",
        onClick: () => openSettings({ kind: "guild", guildId: guild.id, section: "overview" }),
      },
    ];
    if (canGuild("MANAGE_CHANNELS")) {
      items.push(
        { label: "Create Channel", onClick: () => openModal({ kind: "create-channel", guildId: guild.id }) },
        { label: "Create Category", onClick: () => openModal({ kind: "create-category", guildId: guild.id }) },
      );
    }
    if (canGuild("MANAGE_ROLES")) {
      items.push({ label: "Roles", onClick: () => openSettings({ kind: "guild", guildId: guild.id, section: "roles" }) });
    }
    if (guild.ownerId !== boot.me) {
      items.push({
        label: "Leave Server",
        danger: true,
        onClick: async () => {
          const res = await fetch(`/api/guilds/${guild.id}`, { method: "DELETE" }).catch(() => null);
          if (res) toast("Left the server");
          selectGuild(null);
        },
      });
    }
    openMenu({ x, y, items });
  }

  const presence = me ? presenceOf(me) : "offline";
  const presenceOptions: Presence[] = ["online", "idle", "dnd", "offline"];
  const openPresenceMenu = (x: number, y: number) =>
    openMenu({
      x,
      y,
      items: presenceOptions.map((p) => ({
        label: presenceLabel(p),
        icon: <span className={`inline-block h-2.5 w-2.5 rounded-full dot-${p}`} />,
        onClick: () => void saveSettings({ status: p }),
      })),
    });

  const categories = guildId
    ? boot.categories.filter((c) => c.guildId === guildId).sort((a, b) => a.position - b.position)
    : [];
  const guildChannels = guildId
    ? boot.channels.filter((c) => c.guildId === guildId && c.type !== "thread" && canSee(c))
    : [];
  const uncategorized = guildChannels.filter((c) => !c.categoryId).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const dms = boot.channels.filter((c) => c.guildId === null && (boot.channelPermissions[c.id]?.length ?? 0) > 0);

  return (
    <aside
      className="flex h-full w-60 shrink-0 flex-col surface-side"
      aria-label="Channels and direct messages"
      data-testid="channel-sidebar"
    >
      {/* Guild / DM header */}
      {isHome ? (
        <div className="flex h-12 shrink-0 items-center gap-1 border-b border-[var(--c-divider)] px-3 shadow-sm">
          <span className="flex-1 truncate text-[15px] font-semibold text-header">Direct Messages</span>
          <button
            type="button"
            onClick={() => openModal({ kind: "create-group-dm" })}
            aria-label="Create group DM"
            title="Create group DM"
            className="rounded p-1 text-muted hover:text-primary ring-accent hover-row"
          >
            <Plus size={16} />
          </button>
          {onCloseMobile && (
            <button type="button" onClick={onCloseMobile} className="rounded p-1 text-muted md:hidden" aria-label="Close channels">
              <X size={18} />
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            openGuildMenu(r.left + 8, r.bottom + 4);
          }}
          className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--c-divider)] px-3 text-left shadow-sm hover-row ring-accent"
          aria-label={`${guild?.name ?? "Server"} menu`}
          data-testid="guild-header"
        >
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-header">{guild?.name ?? "Server"}</span>
          <ChevronDown size={16} className="text-muted" />
          {onCloseMobile && (
            <span onClick={(e) => { e.stopPropagation(); onCloseMobile(); }} className="rounded p-1 text-muted md:hidden" aria-label="Close channels">
              <X size={18} />
            </span>
          )}
        </button>
      )}

      <nav className="flex-1 overflow-y-auto px-2 py-2 scroll-thin">
        {isHome && (
          <>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent("nexus:open-friends"))}
              className="mb-2 flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[15px] text-muted hover-row hover:text-primary ring-accent"
              data-testid="friends-button"
            >
              <UserPlus size={18} />
              <span className="flex-1">Friends</span>
              {boot.friends.filter((f) => f.toId === boot.me && f.status === "pending").length > 0 && (
                <span className="rounded-full bg-[var(--c-dnd)] px-1.5 text-[11px] font-semibold leading-5 text-white">
                  {boot.friends.filter((f) => f.toId === boot.me && f.status === "pending").length}
                </span>
              )}
            </button>
            {dms.length === 0 && (
              <p className="px-2 py-4 text-sm text-muted">No direct messages yet. Open a member profile to start one.</p>
            )}
            {dms.map((c) => {
              const other =
                c.type === "dm"
                  ? boot.members.find((m) => m.id === (c.recipientIds ?? []).find((id) => id !== boot.me))
                  : null;
              const unread = boot.unreadByChannel[c.id] ?? 0;
              const active = c.id === activeChannelId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    if (Date.now() - longPressAt.current < 700) return;
                    onSelectChannel(c.id);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    openDmMenu(c, e.clientX, e.clientY);
                  }}
                  onTouchStart={(e) => {
                    const t = e.touches[0];
                    startLongPress(() => openDmMenu(c, t.clientX, t.clientY));
                  }}
                  onTouchEnd={cancelLongPress}
                  onTouchMove={cancelLongPress}
                  onTouchCancel={cancelLongPress}
                  data-testid={`dm-${c.id}`}
                  aria-current={active ? "page" : undefined}
                  className={`group flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[15px] ring-accent ${
                    active ? "bg-selected text-header" : "text-muted hover-row hover:text-primary"
                  } ${unread > 0 && !active ? "font-medium text-header" : ""}`}
                >
                  {other ? (
                    <Avatar name={other.name} color={other.color} size={32} presence={presenceOf(other)} showPresence />
                  ) : (
                    <span className="flex h-8 w-8 items-center justify-center rounded-full surface-panel text-muted">
                      <Users size={16} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate">{c.type === "group-dm" ? c.name : other?.name ?? c.name}</span>
                  {unread > 0 && !active && (
                    <span className="rounded-full bg-[var(--c-dnd)] px-1.5 text-[11px] font-semibold leading-5 text-white tabular-nums">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })}
          </>
        )}

        {!isHome && guild && (
          <>
            {uncategorized.map((c) => (
              <div key={c.id}>
                {channelRow(c, false, null, uncategorized)}
                {boot.channels
                  .filter((t) => t.type === "thread" && t.parentId === c.id && canSee(t))
                  .map((t) => channelRow(t, true))}
              </div>
            ))}
            {categories.map((cat) => {
              const channels = guildChannels.filter((c) => c.categoryId === cat.id).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
              const open = !collapsed[cat.id];
              const canManageCategory = canGuild("MANAGE_CHANNELS");
              return (
                <div key={cat.id} className="mt-3 first:mt-0">
                  <div className="group flex items-center gap-0.5 px-1 py-0.5">
                    <button
                      type="button"
                      onClick={() => setCollapsed((p) => ({ ...p, [cat.id]: !p[cat.id] }))}
                      className="flex flex-1 items-center gap-1 text-left text-[12px] font-semibold uppercase tracking-wide text-muted hover:text-primary ring-accent"
                      aria-expanded={open}
                    >
                      {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      <span className="truncate">{cat.name}</span>
                    </button>
                    {canManageCategory && (
                      <>
                        <button
                          type="button"
                          aria-label={`Create channel in ${cat.name}`}
                          title="Create channel"
                          onClick={() => openModal({ kind: "create-channel", guildId: guild.id, categoryId: cat.id })}
                          className="rounded p-0.5 text-muted opacity-0 hover:text-primary group-hover:opacity-100 ring-accent"
                        >
                          <Plus size={14} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Category settings for ${cat.name}`}
                          title="Category settings"
                          onClick={() => openSettings({ kind: "category", guildId: guild.id, categoryId: cat.id, section: "overview" })}
                          className="rounded p-0.5 text-muted opacity-0 hover:text-primary group-hover:opacity-100 ring-accent"
                        >
                          <Settings size={13} />
                        </button>
                      </>
                    )}
                  </div>
                  {open &&
                    channels.map((c) => (
                      <div key={c.id}>
                        {channelRow(c, false, cat.id, channels)}
                        {boot.channels
                          .filter((t) => t.type === "thread" && t.parentId === c.id && canSee(t))
                          .map((t) => channelRow(t, true))}
                      </div>
                    ))}
                </div>
              );
            })}
            {(() => {
              const upcoming = (boot.events ?? [])
                .filter((ev) => ev.guildId === guild.id && new Date(ev.startsAt).getTime() > Date.now() - 3600_000)
                .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
                .slice(0, 3);
              return (
                <div className="mt-4 border-t border-[var(--c-divider)] pt-2" data-testid="sidebar-events">
                  <p className="px-2 pb-1 text-[12px] font-semibold uppercase tracking-wide text-muted">Events</p>
                  {upcoming.length === 0 && <p className="px-2 text-xs text-muted">No upcoming events.</p>}
                  {upcoming.map((ev) => {
                    const on = ev.interested.includes(boot.me);
                    return (
                      <div key={ev.id} className="flex items-start gap-1.5 rounded px-2 py-1 text-[13px] hover-row">
                        <span className="mt-0.5 text-[var(--c-online)]" aria-hidden>●</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-primary">{ev.title}</p>
                          <p className="truncate text-[11px] text-muted">
                            {new Date(ev.startsAt).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}
                            {ev.channelId ? ` · ${boot.channels.find((c) => c.id === ev.channelId)?.name ?? ""}` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          data-testid={`event-rsvp-${ev.id}`}
                          aria-pressed={on}
                          title={on ? "Interested — click to remove" : "Mark as interested"}
                          onClick={async () => {
                            const res = await fetch(`/api/scheduled-events/${ev.id}`, { method: "POST" });
                            if (!res.ok) toast("Could not update interest");
                            await refresh();
                          }}
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                            on ? "bg-[var(--c-online)] text-white" : "bg-input text-muted hover:text-primary"
                          }`}
                        >
                          {on ? "Going" : "Interested"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </>
        )}
      </nav>

      {/* User panel */}
      <div className="flex h-[52px] shrink-0 items-center gap-1 surface-rail px-2" data-testid="user-panel">
        {me && (
          <button
            type="button"
            onClick={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              openPresenceMenu(r.left, r.top - 172);
            }}
            className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-1 text-left hover-selected ring-accent"
            aria-label="Set status"
          >
            <Avatar name={me.name} color={me.color} size={32} presence={presence} bot={me.bot} showPresence ringColor="var(--c-rail)" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold text-header">{me.name}</span>
              <span className="block truncate text-[11px] text-muted">{me.status || presenceLabel(presence).toLowerCase()}</span>
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={() => voice.toggleMute()}
          aria-label={muted ? "Unmute microphone" : "Mute microphone"}
          aria-pressed={muted}
          className={`relative rounded p-1.5 ring-accent hover-selected ${muted ? "text-[var(--c-dnd)]" : "text-muted hover:text-primary"}`}
        >
          {muted ? <MicOff size={18} /> : <Mic size={18} />}
        </button>
        <button
          type="button"
          onClick={() => voice.toggleDeafen()}
          aria-label={deafened ? "Undeafen" : "Deafen"}
          aria-pressed={deafened}
          className={`relative rounded p-1.5 ring-accent hover-selected ${deafened ? "text-[var(--c-dnd)]" : "text-muted hover:text-primary"}`}
        >
          <Headphones size={18} />
        </button>
        <button
          type="button"
          onClick={() => openSettings({ kind: "user", section: "account" })}
          aria-label="User settings"
          className="rounded p-1.5 text-muted hover:text-primary ring-accent hover-selected"
        >
          <Settings size={18} />
        </button>
        <button
          type="button"
          onClick={() => openSettings({ kind: "user", section: "notifications" })}
          aria-label="Notification settings"
          className="hidden rounded p-1.5 text-muted hover:text-primary ring-accent hover-selected sm:block"
        >
          <Bell size={18} />
        </button>
      </div>
    </aside>
  );
}
