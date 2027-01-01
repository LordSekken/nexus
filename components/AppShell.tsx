"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Compass, Hash, MessageSquare, Users, X } from "@/components/icons";
import { AppCtx, type AppCtxValue, type ModalState, type SettingsScreen } from "./AppContext";
import ServerRail from "./ServerRail";
import Sidebar from "./Sidebar";
import Header from "./Header";
import MembersPanel from "./MembersPanel";
import ChatArea from "./chat/ChatArea";
import SearchModal from "./SearchModal";
import FriendsModal from "./FriendsModal";
import ModalHost from "./Modals";
import SettingsRoot from "./SettingsRoot";
import ContextMenu, { type MenuItem } from "./ContextMenu";
import { useVoice } from "./useVoice";
import { playPing, showDesktopNotification, updateUnreadTitle } from "./notify";
import type { Bootstrap, Channel, MessageView, Notification as NexusNotification, UserSettings } from "@/lib/types";

type Props = {
  bootstrap: Bootstrap;
};

type MobileView = "chat" | "channels" | "members";

export default function AppShell({ bootstrap }: Props) {
  const [boot, setBoot] = useState<Bootstrap>(bootstrap);
  const [activeGuildId, setActiveGuildId] = useState<string | null>(bootstrap.myGuildIds[0] ?? null);
  const [activeChannelId, setActiveChannelId] = useState<string>(() => pickDefaultChannel(bootstrap, bootstrap.myGuildIds[0] ?? null));
  const [membersVisible, setMembersVisible] = useState(true);
  const [mobileView, setMobileView] = useState<MobileView>("chat");
  const [serverDrawer, setServerDrawer] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const [botModal, setBotModal] = useState<{ interactionId: string; messageId: string; title: string; custom_id: string; inputs: Array<{ custom_id: string; label: string; placeholder?: string; required?: boolean }> } | null>(null);
  const [botValues, setBotValues] = useState<Record<string, string>>({});
  const [botError, setBotError] = useState<string | null>(null);
  const [settingsStack, setSettingsStack] = useState<SettingsScreen[] | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[]; header?: ReactNode } | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [pins, setPins] = useState<MessageView[] | null>(null);
  const [focusMessageId, setFocusMessageId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bootRef = useRef(boot);
  bootRef.current = boot;

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/bootstrap");
      if (!res.ok) return;
      const data = (await res.json()) as Bootstrap;
      setBoot(data);
    } catch {
      /* keep last known state */
    }
  }, []);

  // Apply theme + font scale from settings
  useEffect(() => {
    document.documentElement.dataset.theme = boot.settings.theme;
    document.documentElement.style.setProperty("--nexus-font-scale", String(boot.settings.fontScale / 100));
    try {
      localStorage.setItem("nexus-theme", boot.settings.theme);
    } catch {
      /* private mode */
    }
  }, [boot.settings.theme, boot.settings.fontScale]);

  // Apply accessibility settings (per account) on the root element
  useEffect(() => {
    const root = document.documentElement;
    if (boot.settings.reduceMotion) root.dataset.reduceMotion = "true";
    else delete root.dataset.reduceMotion;
    if (boot.settings.highContrast) root.dataset.contrast = "high";
    else delete root.dataset.contrast;
  }, [boot.settings.reduceMotion, boot.settings.highContrast]);

  // Live push events (SSE). Replaces polling: the server sends messages, typing,
  // presence, channels, roles and notifications as they happen.
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueRefresh = useCallback(() => {
    if (refreshTimer.current) return;
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null;
      void refresh();
    }, 120);
  }, [refresh]);
  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource("/api/events");
    } catch {
      return;
    }
    es.addEventListener("ready", () => void refresh());
    es.addEventListener("nexus", (e) => {
      let ev: { type?: string; channelId?: string | null; data?: unknown };
      try {
        ev = JSON.parse((e as MessageEvent).data);
      } catch {
        return;
      }
      if (!ev || typeof ev.type !== "string") return;
      if (ev.type === "notification") {
        const n = ev.data as NexusNotification | undefined;
        if (n && typeof n.kind === "string") {
          const ns = bootRef.current.settings.notifications;
          const tone = ns.sound ?? "chime";
          const vol = ns.soundVolume ?? 70;
          if (n.kind === "dm") {
            if (ns.dmSounds) playPing("dm", tone, vol);
          } else if (ns.messageSounds) {
            if (!ns.mentionsOnly || n.kind === "mention" || n.kind === "reply") playPing(n.kind, tone, vol);
          }
          if (ns.desktop) showDesktopNotification(n);
        }
        queueRefresh();
        return;
      }
      if (ev.type === "interaction.response") {
        const d = ev.data as { interactionId?: string; messageId?: string; modal?: { title: string; custom_id: string; inputs: Array<{ custom_id: string; label: string; placeholder?: string; required?: boolean }> } } | undefined;
        if (d?.modal) {
          setBotValues({});
          setBotError(null);
          setBotModal({ interactionId: d.interactionId ?? "", messageId: d.messageId ?? "", title: d.modal.title, custom_id: d.modal.custom_id, inputs: d.modal.inputs });
        }
        return;
      }
      if (ev.type.startsWith("message.") || ev.type === "typing") {
        if (ev.channelId) window.dispatchEvent(new CustomEvent("nexus:channel-event", { detail: ev }));
        if (ev.type !== "typing" && ev.type !== "message.pin") queueRefresh();
        return;
      }
      queueRefresh();
    });
    return () => {
      es?.close();
      if (refreshTimer.current) {
        clearTimeout(refreshTimer.current);
        refreshTimer.current = null;
      }
    };
  }, [refresh, queueRefresh]);

  // Unread badge in the tab title (Notifications → Unread badge).
  const unreadTotal = useMemo(
    () => Object.values(boot.unreadByChannel ?? {}).reduce((a, b) => a + b, 0),
    [boot.unreadByChannel],
  );
  useEffect(() => {
    updateUnreadTitle(unreadTotal, boot.settings.notifications.unreadBadge);
  }, [unreadTotal, boot.settings.notifications.unreadBadge]);

  // refs used by the global keyboard handler (defined before useVoice)
  const activeChannelRef = useRef<string | null>(null);
  const voiceRef = useRef<ReturnType<typeof useVoice> | null>(null);

  // Keyboard shortcuts + custom events
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        voiceRef.current?.toggleMute();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        voiceRef.current?.toggleDeafen();
        return;
      }
      if (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        const b = bootRef.current;
        const list = b.channels.filter((c) => (b.channelPermissions[c.id]?.length ?? 0) > 0 && c.type !== "thread");
        if (list.length === 0) return;
        e.preventDefault();
        const idx = list.findIndex((c) => c.id === activeChannelRef.current);
        const step = e.key === "ArrowDown" ? 1 : -1;
        const next = list[(idx + step + list.length) % list.length];
        if (next) window.dispatchEvent(new CustomEvent("nexus:goto", { detail: { channelId: next.id } }));
        return;
      }
      if (e.key === "Escape") {
        setPinsOpen(false);
        setServerDrawer(false);
        setShortcutsOpen(false);
        setModal(null);
      }
    };
    const onRefresh = () => void refresh();
    const onGoto = (e: Event) => {
      const detail = (e as CustomEvent).detail as string | { channelId: string; messageId?: string };
      const channelId = typeof detail === "string" ? detail : detail.channelId;
      const messageId = typeof detail === "string" ? undefined : detail.messageId;
      const ch = bootRef.current.channels.find((c) => c.id === channelId);
      if (!ch) return;
      setActiveGuildId(ch.guildId);
      setActiveChannelId(channelId);
      setThreadId(null);
      setMobileView("chat");
      setFocusMessageId(messageId ?? null);
    };
    const onFriends = () => setFriendsOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("nexus:refresh", onRefresh);
    window.addEventListener("nexus:goto", onGoto);
    window.addEventListener("nexus:open-friends", onFriends);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("nexus:refresh", onRefresh);
      window.removeEventListener("nexus:goto", onGoto);
      window.removeEventListener("nexus:open-friends", onFriends);
    };
  }, [refresh]);

  const accessible = useCallback((c: Channel) => (boot.channelPermissions[c.id]?.length ?? 0) > 0, [boot.channelPermissions]);

  const channel = useMemo(() => {
    const found = boot.channels.find((c) => c.id === activeChannelId);
    if (found && accessible(found)) return found;
    return boot.channels.find((c) => c.id === activeChannelId) ?? boot.channels.find(accessible) ?? boot.channels[0];
  }, [boot.channels, activeChannelId, accessible]);

  const thread = threadId ? boot.channels.find((c) => c.id === threadId && accessible(c)) ?? null : null;

  const selectChannel = useCallback((channelId: string) => {
    setActiveChannelId(channelId);
    setThreadId(null);
    setMobileView("chat");
    setSearchOpen(false);
    setFriendsOpen(false);
    setPinsOpen(false);
    setFocusMessageId(null);
  }, []);

  const selectGuild = useCallback(
    (guildId: string | null) => {
      setActiveGuildId(guildId);
      setThreadId(null);
      setServerDrawer(false);
      setActiveChannelId(pickDefaultChannel(bootRef.current, guildId));
      setMobileView("chat");
    },
    [],
  );

  const openThread = useCallback(async (id: string) => {
    const ch = bootRef.current.channels.find((c) => c.id === id);
    if (!ch) return;
    setThreadId(id);
    if (ch.guildId) {
      const res = await fetch(`/api/threads/${id}/join`, { method: "POST" }).catch(() => null);
      const data = res && res.ok ? ((await res.json()) as { thread?: Channel }) : null;
      if (data?.thread) {
        setBoot((prev) => ({ ...prev, channels: prev.channels.map((c) => (c.id === id ? data.thread! : c)) }));
      }
    }
  }, []);

  const openSettings = useCallback((route: SettingsScreen) => {
    setSettingsStack([route]);
    setMenu(null);
  }, []);

  const openProfile = useCallback((memberId: string, guildId?: string | null) => {
    setModal({ kind: "profile", memberId, guildId: guildId ?? activeGuildId });
  }, [activeGuildId]);

  const openMenu = useCallback((m: { x: number; y: number; items: MenuItem[]; header?: ReactNode }) => setMenu(m), []);

  activeChannelRef.current = activeChannelId;
  const voice = useVoice({
    meId: boot.me,
    pttMode: boot.settings.voice.inputMode === "push",
    voiceSettings: boot.settings.voice,
    onError: toast,
  });
  voiceRef.current = voice;

  const canGuild = useCallback(
    (guildId: string | null | undefined, perm: string) => !!guildId && (boot.guildPermissions[guildId] ?? []).includes(perm),
    [boot.guildPermissions],
  );
  const canChannel = useCallback(
    (channelId: string, perm: string) => (boot.channelPermissions[channelId] ?? []).includes(perm),
    [boot.channelPermissions],
  );

  const saveSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      setBoot((prev) => {
        const next = {
          ...prev,
          settings: {
            ...prev.settings,
            ...patch,
            notifications: { ...prev.settings.notifications, ...(patch.notifications ?? {}) },
            voice: { ...prev.settings.voice, ...(patch.voice ?? {}) },
            privacy: { ...prev.settings.privacy, ...(patch.privacy ?? {}) },
            twoFactor: { ...prev.settings.twoFactor, ...(patch.twoFactor ?? {}) },
          },
        };
        return next;
      });
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = (await res.json()) as { settings: UserSettings };
        setBoot((prev) => ({ ...prev, settings: data.settings }));
      } else {
        toast("Could not save settings");
      }
      await refresh();
    },
    [refresh, toast],
  );

  const openPins = useCallback(async () => {
    if (!channel) return;
    setPinsOpen(true);
    setPins(null);
    try {
      const res = await fetch(`/api/channels/${channel.id}/pins`);
      const data = (await res.json()) as { messages?: MessageView[] };
      setPins(data.messages ?? []);
    } catch {
      setPins([]);
    }
  }, [channel]);

  const channelsInGuild = useMemo(() => {
    const gid = channel?.guildId ?? null;
    if (gid) {
      return boot.channels.filter((c) => c.guildId === gid && c.type !== "voice" && c.type !== "thread" && accessible(c));
    }
    return boot.channels.filter((c) => c.guildId === null && accessible(c));
  }, [boot.channels, channel?.guildId, accessible]);

  // Swipe between channels on phone
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, pre, img, a")) {
      touchStart.current = null;
      return;
    }
    const touch = e.touches[0];
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart.current || !channel) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - touchStart.current.x;
    const dy = touch.clientY - touchStart.current.y;
    touchStart.current = null;
    if (Math.abs(dx) < 70 || Math.abs(dy) > 60) return;
    const list = channelsInGuild;
    const idx = list.findIndex((c) => c.id === channel.id);
    if (idx < 0) return;
    const next = dx < 0 ? list[idx + 1] : list[idx - 1];
    if (next) selectChannel(next.id);
  };

  const threads = useMemo(
    () => (channel ? boot.channels.filter((t) => t.type === "thread" && t.parentId === channel.id && (t.archived || accessible(t))) : []),
    [boot.channels, channel, accessible],
  );

  const ctx: AppCtxValue = {
    boot,
    refresh,
    toast,
    selectChannel,
    selectGuild,
    openThread,
    openSettings,
    openProfile,
    openMenu,
    openModal: setModal,
    closeModal: () => setModal(null),
    canGuild,
    canChannel,
    saveSettings,
    isBotUser: false,
    voice,
  };

  const activeGuild = activeGuildId ? boot.guilds.find((g) => g.id === activeGuildId) : null;
  const showMembers = !!channel?.guildId && membersVisible;

  return (
    <AppCtx.Provider value={ctx}>
      <div id="nexus-root" className="flex h-dvh flex-col overflow-hidden surface-chat text-primary">
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Desktop: server rail + channel sidebar */}
          <div className="hidden md:flex">
            <ServerRail activeGuildId={activeGuild?.id ?? null} onHome={() => selectGuild(null)} onSelect={(id) => selectGuild(id)} />
            <Sidebar activeChannelId={channel?.id ?? ""} onSelectChannel={selectChannel} />
          </div>

          {/* Phone: channels view */}
          {mobileView === "channels" && (
            <div className="flex w-full surface-side md:hidden">
              <Sidebar activeChannelId={channel?.id ?? ""} onSelectChannel={selectChannel} onCloseMobile={() => setMobileView("chat")} />
            </div>
          )}

          {/* Phone: members view */}
          {mobileView === "members" && (
            <div className="flex w-full flex-col surface-side md:hidden">
              <div className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--c-divider)] px-3 pt-safe">
                <Users size={18} className="text-muted" />
                <span className="flex-1 text-[15px] font-semibold text-header">Members{activeGuild ? ` — ${activeGuild.name}` : ""}</span>
                <button type="button" onClick={() => setMobileView("chat")} aria-label="Close members" className="rounded p-1 text-muted">
                  <X size={18} />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <MembersPanel guildId={activeGuildId} channelId={channel?.id} />
              </div>
            </div>
          )}

          {/* Main chat pane */}
          <div className={`min-w-0 flex-1 flex-col overflow-hidden ${mobileView === "chat" ? "flex" : "hidden md:flex"}`}>
            {channel && (
              <Header
                channel={channel}
                membersVisible={membersVisible}
                onToggleMembers={() => setMembersVisible((v) => !v)}
                onOpenPins={() => void openPins()}
                onOpenSidebar={() => setMobileView("channels")}
                onOpenSearch={() => setSearchOpen(true)}
                threads={threads}
                onOpenThread={(id) => void openThread(id)}
              />
            )}
            <div className="flex min-h-0 flex-1 overflow-hidden" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
              {channel ? (
                channel.guildId && (boot.channelPermissions[channel.id] ?? []).length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
                    <Hash size={40} className="text-muted" />
                    <p className="text-lg font-semibold text-header">You do not have access to this channel</p>
                    <p className="text-sm text-muted">Ask a moderator to add a role or member override for you.</p>
                  </div>
                ) : (
                  <ChatArea key={channel.id} channel={channel} focusMessageId={focusMessageId} />
                )
              ) : (
                <div className="flex flex-1 items-center justify-center text-muted">No channels yet.</div>
              )}

              {/* Thread panel (desktop side panel, phone full overlay) */}
              {thread && (
                <aside
                  className="fixed inset-0 z-40 flex flex-col surface-chat md:static md:z-auto md:w-[380px] md:shrink-0 md:border-l md:border-[var(--c-divider)]"
                  aria-label={`Thread ${thread.name}`}
                  data-testid="thread-panel"
                >
                  <div className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--c-divider)] px-3 pt-safe">
                    <MessageSquare size={18} className="text-muted" />
                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-header">{thread.name}</span>
                    {(thread.tags ?? []).slice(0, 3).map((t) => (
                      <span key={t} data-testid={`thread-tag-${t}`} className="hidden max-w-[90px] truncate rounded-full bg-[var(--c-accent)]/20 px-2 py-0.5 text-[11px] font-medium text-accent sm:inline">
                        {t}
                      </span>
                    ))}
                    {thread.postResolved && (
                      <span data-testid="thread-resolved" className="rounded-full bg-[var(--c-online)]/20 px-2 py-0.5 text-[11px] font-semibold text-[var(--c-online)]">
                        Resolved
                      </span>
                    )}
                    {(() => {
                      const parent = thread.parentId ? boot.channels.find((c) => c.id === thread.parentId) : undefined;
                      if (parent?.type !== "forum") return null;
                      const canResolve = thread.ownerId === boot.me || (boot.channelPermissions[parent.id] ?? []).includes("MANAGE_THREADS");
                      if (!canResolve) return null;
                      return (
                        <button
                          type="button"
                          data-testid="thread-resolve"
                          onClick={async () => {
                            const res = await fetch(`/api/threads/${thread.id}/resolve`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ resolved: !thread.postResolved }),
                            });
                            if (res.ok) await refresh();
                          }}
                          className="shrink-0 rounded bg-input px-2 py-1 text-[11px] font-semibold text-primary ring-accent"
                        >
                          {thread.postResolved ? "Reopen" : "Resolve"}
                        </button>
                      );
                    })()}
                    <span className="hidden text-xs text-muted sm:block">Thread</span>
                    <button type="button" onClick={() => setThreadId(null)} aria-label="Close thread" className="rounded p-1.5 text-muted hover:text-primary">
                      <X size={18} />
                    </button>
                  </div>
                  <ChatArea channel={thread} embedded onCloseThread={() => setThreadId(null)} />
                </aside>
              )}
            </div>
          </div>

          {/* Desktop member list */}
          {showMembers && (
            <aside className="hidden w-60 shrink-0 surface-side lg:block" aria-label="Members">
              <MembersPanel guildId={activeGuildId} channelId={channel?.id} />
            </aside>
          )}

          {/* Phone: servers drawer */}
          {serverDrawer && (
            <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-label="Servers">
              <div className="absolute inset-0 bg-black/60" onClick={() => setServerDrawer(false)} aria-hidden />
              <div className="relative z-10 flex h-full surface-rail pt-safe" data-testid="server-drawer">
                <ServerRail activeGuildId={activeGuild?.id ?? null} onHome={() => selectGuild(null)} onSelect={(id) => selectGuild(id)} />
                <div className="flex w-56 flex-col surface-side p-2">
                  <p className="px-2 py-2 text-sm font-semibold text-header">Servers</p>
                  {boot.guilds
                    .filter((g) => boot.myGuildIds.includes(g.id))
                    .map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => selectGuild(g.id)}
                        className={`flex items-center gap-2 rounded px-2 py-2 text-left text-sm hover-row ${g.id === activeGuildId ? "bg-selected text-header" : "text-muted"}`}
                      >
                        <span className="flex h-7 w-7 items-center justify-center rounded-xl text-xs font-bold text-white" style={{ background: g.color }}>
                          {g.icon || g.name.slice(0, 1)}
                        </span>
                        <span className="truncate">{g.name}</span>
                      </button>
                    ))}
                  <button type="button" onClick={() => { setServerDrawer(false); setModal({ kind: "create-server" }); }} className="mt-2 rounded bg-input px-2 py-2 text-sm text-[var(--c-online)]">
                    + Add a Server
                  </button>
                  <button
                    type="button"
                    data-testid="drawer-discover"
                    onClick={() => { setServerDrawer(false); setModal({ kind: "discover" }); }}
                    className="mt-1 rounded bg-input px-2 py-2 text-sm text-primary"
                  >
                    Explore Public Servers
                  </button>
                  <button type="button" onClick={() => setServerDrawer(false)} className="mt-auto rounded bg-input px-2 py-2 text-sm text-primary">
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Phone bottom navigation */}
        <nav
          className="bottom-nav flex shrink-0 items-stretch justify-around border-t border-[var(--c-divider)] surface-rail md:hidden"
          aria-label="Main navigation"
          data-testid="mobile-bottom-nav"
        >
          {(
            [
              ["servers", "Servers", <Compass key="c" size={20} />],
              ["channels", "Channels", <Hash key="h" size={20} />],
              ["chat", "Chat", <MessageSquare key="m" size={20} />],
              ["members", "Members", <Users key="u" size={20} />],
            ] as const
          ).map(([id, label, icon]) => {
            const active = (id === "servers" && serverDrawer) || (id !== "servers" && mobileView === id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === "servers") setServerDrawer(true);
                  else setMobileView(id);
                }}
                aria-label={label}
                aria-pressed={active}
                data-testid={`mobile-tab-${id}`}
                className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${active ? "text-header" : "text-muted"}`}
              >
                {icon}
                {label}
              </button>
            );
          })}
        </nav>

        {/* Overlays */}
        <SearchModal
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          onJump={(channelId, messageId) => {
            const ch = boot.channels.find((c) => c.id === channelId);
            if (ch) {
              setActiveGuildId(ch.guildId);
              selectChannel(channelId);
              setFocusMessageId(messageId);
            }
          }}
        />
        <FriendsModal open={friendsOpen} onClose={() => setFriendsOpen(false)} />
        <ModalHost modal={modal} onClose={() => setModal(null)} />
        {botModal && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4" data-testid="bot-modal">
            <form
              className="w-full max-w-md rounded-xl border border-[var(--c-divider)] surface-float p-5"
              onSubmit={async (e) => {
                e.preventDefault();
                for (const inp of botModal.inputs) {
                  if (inp.required !== false && !(botValues[inp.custom_id] ?? "").trim()) {
                    setBotError(`${inp.label} is required`);
                    return;
                  }
                }
                const res = await fetch("/api/interactions", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ type: "modal_submit", messageId: botModal.messageId, customId: botModal.custom_id, values: botValues }),
                });
                if (res.ok) setBotModal(null);
                else setBotError("Could not send the form");
              }}
            >
              <h2 className="mb-3 text-lg font-semibold text-header">{botModal.title}</h2>
              {botModal.inputs.map((inp) => (
                <label key={inp.custom_id} className="mb-3 block text-sm text-muted">
                  {inp.label}
                  <input
                    value={botValues[inp.custom_id] ?? ""}
                    onChange={(e) => setBotValues((v) => ({ ...v, [inp.custom_id]: e.target.value }))}
                    placeholder={inp.placeholder}
                    className="mt-1 w-full rounded bg-input px-3 py-2 text-primary"
                  />
                </label>
              ))}
              {botError && <p className="mb-2 text-sm text-danger">{botError}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setBotModal(null)} className="rounded px-3 py-1.5 text-sm text-muted">Cancel</button>
                <button type="submit" className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white">Submit</button>
              </div>
            </form>
          </div>
        )}
        {(() => {
          const pending = boot.guilds.find((g) => boot.myGuildIds.includes(g.id) && boot.screening?.[g.id]?.enabled && !boot.screening[g.id].accepted);
          if (!pending) return null;
          return (
            <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-4" data-testid="screening-gate">
              <div className="w-full max-w-md rounded-xl border border-[var(--c-divider)] surface-float p-5">
                <h2 className="text-lg font-semibold text-header">Welcome to {pending.name}</h2>
                <p className="mt-1 text-sm text-muted">Read the rules and accept them before you can post.</p>
                <ul className="mt-3 max-h-60 list-disc overflow-y-auto pl-5 text-sm text-primary scroll-thin">
                  {(boot.screening[pending.id]?.rules ?? []).map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="mt-4 w-full rounded bg-accent px-3 py-2 text-sm font-medium text-white"
                  onClick={async () => {
                    const res = await fetch(`/api/guilds/${pending.id}/screening`, { method: "POST" });
                    if (res.ok) await refresh();
                    else toast("Could not accept the rules");
                  }}
                >
                  Accept rules
                </button>
              </div>
            </div>
          );
        })()}
        {shortcutsOpen && (
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
            onClick={() => setShortcutsOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-xl surface-float p-5 shadow-2xl"
              role="dialog"
              aria-modal="true"
              aria-label="Keyboard shortcuts"
              data-testid="shortcuts-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center">
                <h2 className="flex-1 text-base font-semibold text-header">Keyboard shortcuts</h2>
                <button
                  type="button"
                  onClick={() => setShortcutsOpen(false)}
                  aria-label="Close shortcuts"
                  className="rounded p-1 text-muted hover:text-primary"
                >
                  <X size={18} />
                </button>
              </div>
              <ul className="space-y-2 text-sm">
                {[
                  ["Ctrl / Cmd + K", "Search messages"],
                  ["Ctrl / Cmd + /", "Show this shortcut list"],
                  ["Ctrl + Shift + M", "Mute or unmute the microphone"],
                  ["Ctrl + Shift + D", "Deafen or undeafen"],
                  ["Alt + ↓ / Alt + ↑", "Next or previous channel"],
                  ["Space (hold)", "Push to talk, when Input Mode is Push to Talk"],
                  ["Enter / Shift + Enter", "Send message / new line"],
                  ["Esc", "Close menus, dialogs and panels"],
                ].map(([keys, what]) => (
                  <li key={keys} className="flex items-center justify-between gap-3">
                    <span className="text-muted">{what}</span>
                    <kbd className="rounded bg-input px-2 py-0.5 text-xs font-medium text-primary">{keys}</kbd>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
        {settingsStack && <SettingsRoot stack={settingsStack} setStack={(s) => setSettingsStack(s)} onClose={() => setSettingsStack(null)} />}

        {pinsOpen && (
          <div className="fixed inset-0 z-[70] flex justify-end bg-black/40 max-md:items-end" onClick={() => setPinsOpen(false)}>
            <aside
              className="flex h-full w-[min(400px,92vw)] flex-col surface-side shadow-2xl animate-pop max-md:h-[70vh] max-md:w-full max-md:rounded-t-2xl"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-label="Pinned messages"
            >
              <div className="flex items-center gap-2 border-b border-[var(--c-divider)] px-4 py-3 pt-safe">
                <span className="flex-1 text-sm font-semibold text-header">Pinned Messages</span>
                <button type="button" onClick={() => setPinsOpen(false)} aria-label="Close pins" className="rounded p-1 text-muted hover:text-primary">
                  <X size={18} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-2 scroll-thin">
                {pins === null && <p className="p-4 text-sm text-muted">Loading…</p>}
                {pins?.length === 0 && <p className="p-4 text-sm text-muted">No pinned messages in this channel yet.</p>}
                {pins?.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setPinsOpen(false);
                      setFocusMessageId(m.id);
                    }}
                    className="block w-full rounded-lg px-3 py-2 text-left hover-row ring-accent"
                  >
                    <span className="text-xs font-semibold" style={{ color: boot.members.find((x) => x.id === m.authorId)?.color }}>
                      {boot.members.find((x) => x.id === m.authorId)?.name ?? "Unknown"}
                    </span>
                    <span className="ml-2 text-[11px] text-muted">{new Date(m.ts).toLocaleString()}</span>
                    <p className="line-clamp-2 text-sm text-primary">{m.text || "(attachment)"}</p>
                  </button>
                ))}
              </div>
            </aside>
          </div>
        )}

        {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} header={menu.header} onClose={() => setMenu(null)} />}

        {toastMsg && (
          <div className="pointer-events-none fixed bottom-20 left-1/2 z-[90] -translate-x-1/2 rounded-lg bg-[#111214] px-4 py-2.5 text-sm font-medium text-white shadow-2xl animate-pop md:bottom-8" role="status">
            {toastMsg}
          </div>
        )}
      </div>
    </AppCtx.Provider>
  );
}

function pickDefaultChannel(boot: Bootstrap, guildId: string | null): string {
  const accessible = (c: Channel) => (boot.channelPermissions[c.id]?.length ?? 0) > 0;
  if (guildId) {
    const list = boot.channels.filter((c) => c.guildId === guildId && c.type !== "thread" && c.type !== "voice" && accessible(c));
    return list[0]?.id ?? boot.channels.find((c) => c.guildId === guildId)?.id ?? "";
  }
  const dm = boot.channels.find((c) => c.guildId === null && accessible(c));
  return dm?.id ?? "";
}
