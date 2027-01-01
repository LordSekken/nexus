"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AtSign, Hash, Pin } from "@/components/icons";
import { useApp } from "@/components/AppContext";
import Markdown from "@/components/Markdown";
import MessageItem from "./MessageItem";
import MessageInput from "./MessageInput";
import VoiceRoom from "@/components/VoiceRoom";
import { dayKey, dayLabel } from "@/lib/client";
import type { Channel, Member, MessageView } from "@/lib/types";
import ForumView from "./ForumView";

/** Above this many messages the list is virtualised (only the visible window is in the DOM). */
const VIRTUAL_THRESHOLD = 120;

type Props = {
  channel: Channel;
  embedded?: boolean;
  onCloseThread?: () => void;
  focusMessageId?: string | null;
};

export default function ChatArea({ channel, embedded, onCloseThread, focusMessageId }: Props) {
  const { boot, selectChannel, openThread, toast, refresh, canChannel } = useApp();
  const [messages, setMessages] = useState<MessageView[] | null>(null);
  const [typing, setTyping] = useState<Array<{ id: string; name: string; color: string }>>([]);
  const [replyTo, setReplyTo] = useState<MessageView | null>(null);
  const [threadMap, setThreadMap] = useState<Record<string, string>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  // --- virtual list state: measured row heights + scroll viewport ---
  const rowHeights = useRef<Map<string, number>>(new Map());
  const scrollRaf = useRef<number | null>(null);
  const [scrollPos, setScrollPos] = useState({ top: 0, height: 0 });

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setScrollPos((p) => ({ ...p, height: el.clientHeight })));
    ro.observe(el);
    setScrollPos((p) => ({ ...p, height: el.clientHeight }));
    return () => ro.disconnect();
  }, [channel.id]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/messages?channelId=${encodeURIComponent(channel.id)}`);
      if (!res.ok) {
        setMessages([]);
        return;
      }
      const data = (await res.json()) as { messages: MessageView[]; threads?: Channel[] };
      setMessages((prev) => {
        // keep optimistic temp messages until the server echoes them
        const temps = (prev ?? []).filter((m) => m.id.startsWith("tmp-"));
        return [...data.messages, ...temps].sort((a, b) => a.ts.localeCompare(b.ts));
      });
      if (data.threads) {
        setThreadMap(Object.fromEntries(data.threads.map((t) => [t.id, ""])));
      }
    } catch {
      setMessages((prev) => prev ?? []);
    }
  }, [channel.id]);

  useEffect(() => {
    setMessages(null);
    setReplyTo(null);
    setTyping([]);
    nearBottom.current = true;
    void load();
    void fetch(`/api/channels/${channel.id}/read`, { method: "POST" }).catch(() => {});
    window.dispatchEvent(new Event("nexus:refresh"));
  }, [channel.id, load]);

  // Live updates: the app shell forwards SSE channel events as "nexus:channel-event".
  useEffect(() => {
    let typingTimer: ReturnType<typeof setTimeout> | null = null;
    const loadTyping = async () => {
      try {
        const res = await fetch(`/api/channels/${channel.id}/typing`);
        if (!res.ok) return;
        const data = (await res.json()) as { typing: Array<{ id: string; name: string; color: string }> };
        setTyping(data.typing);
      } catch {
        /* ignore */
      }
    };
    const onEvent = (e: Event) => {
      const ev = (e as CustomEvent).detail as { type?: string; channelId?: string };
      if (!ev || ev.channelId !== channel.id) return;
      if (ev.type === "typing") {
        if (typingTimer) clearTimeout(typingTimer);
        typingTimer = setTimeout(() => void loadTyping(), 200);
        return;
      }
      if (ev.type && ev.type.startsWith("message.")) void load();
    };
    window.addEventListener("nexus:channel-event", onEvent);
    void loadTyping();
    return () => {
      window.removeEventListener("nexus:channel-event", onEvent);
      if (typingTimer) clearTimeout(typingTimer);
    };
  }, [channel.id, load]);

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    if (messages && nearBottom.current) scrollToBottom();
  }, [messages, scrollToBottom]);

  useEffect(() => {
    if (focusMessageId && messages) {
      const highlight = () => {
        const el = document.getElementById(`msg-${focusMessageId}`);
        if (el) {
          el.scrollIntoView({ block: "center" });
          el.classList.add("bg-selected");
          setTimeout(() => el.classList.remove("bg-selected"), 1800);
        }
      };
      if (messages.length > VIRTUAL_THRESHOLD) {
        // Jump roughly to the row first; the virtual window then renders it.
        const idx = messages.findIndex((m) => m.id === focusMessageId);
        const sc = scrollRef.current;
        if (idx >= 0 && sc) {
          sc.scrollTop = Math.max(0, idx * 70 - 200);
          setScrollPos((p) => ({ ...p, top: sc.scrollTop }));
        }
        const t = setTimeout(highlight, 90);
        return () => clearTimeout(t);
      }
      highlight();
    }
  }, [focusMessageId, messages]);

  // Measure rows that are in the DOM so the virtual list learns real heights.
  const virtual = (messages?.length ?? 0) > VIRTUAL_THRESHOLD;
  useLayoutEffect(() => {
    const sc = scrollRef.current;
    if (!virtual || !sc) return;
    sc.querySelectorAll<HTMLElement>("[data-mid]").forEach((el) => {
      const id = el.dataset.mid;
      if (!id) return;
      const h = el.offsetHeight;
      if (h > 0 && rowHeights.current.get(id) !== h) rowHeights.current.set(id, h);
    });
  });

  // Work out the visible slice and the spacer heights above and below it.
  let visStart = 0;
  let visEnd = messages?.length ?? 0;
  let topPad = 0;
  let bottomPad = 0;
  if (virtual && messages) {
    const headH = embedded ? 0 : 170;
    const est = (i: number) => {
      const m = messages[i];
      const prev = messages[i - 1];
      const newDay = !prev || dayKey(prev.ts) !== dayKey(m.ts);
      const compact =
        !!prev &&
        !newDay &&
        prev.authorId === m.authorId &&
        !m.replyToId &&
        new Date(m.ts).getTime() - new Date(prev.ts).getTime() < 5 * 60_000 &&
        m.kind !== "action" &&
        prev.kind !== "action";
      return (newDay ? 40 : 0) + (rowHeights.current.get(m.id) ?? (compact ? 34 : 78));
    };
    const startY = scrollPos.top - headH;
    const endY = startY + Math.max(scrollPos.height, 600);
    const OVER = 600;
    visStart = messages.length;
    visEnd = 0;
    let y = 0;
    for (let i = 0; i < messages.length; i++) {
      const h = est(i);
      if (y + h >= startY - OVER && visStart === messages.length) visStart = i;
      if (y <= endY + OVER) visEnd = i + 1;
      y += h;
    }
    if (visStart > visEnd) visStart = Math.max(0, visEnd - 1);
    visStart = Math.max(0, Math.min(visStart, messages.length - 1));
    for (let i = 0; i < visStart; i++) topPad += est(i);
    for (let i = visEnd; i < messages.length; i++) bottomPad += est(i);
  }

  // Mark read when new messages arrive while viewing
  const lastCount = useRef(0);
  useEffect(() => {
    if (!messages) return;
    if (messages.length !== lastCount.current) {
      lastCount.current = messages.length;
      void fetch(`/api/channels/${channel.id}/read`, { method: "POST" })
        .then(() => window.dispatchEvent(new Event("nexus:refresh")))
        .catch(() => {});
    }
  }, [messages, channel.id]);

  const onSent = useCallback((msg: MessageView, tempId: string) => {
    nearBottom.current = true;
    setMessages((prev) => {
      if (!prev) return [msg];
      const withoutTemp = prev.filter((m) => m.id !== tempId && m.id !== msg.id);
      return [...withoutTemp, msg].sort((a, b) => a.ts.localeCompare(b.ts));
    });
    if (msg.id.startsWith("tmp-")) return;
    void refresh();
  }, [refresh]);

  const onSendFailed = useCallback((tempId: string) => {
    setMessages((prev) => (prev ? prev.filter((m) => m.id !== tempId) : prev));
  }, []);

  const onEdit = useCallback(async (id: string, text: string) => {
    const res = await fetch(`/api/messages/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (res.ok) {
      const data = (await res.json()) as { message: MessageView };
      setMessages((prev) => (prev ? prev.map((m) => (m.id === id ? data.message : m)) : prev));
    } else {
      toast("Could not edit that message");
    }
  }, [toast]);

  const onDelete = useCallback(
    async (id: string) => {
      setMessages((prev) => (prev ? prev.filter((m) => m.id !== id) : prev));
      const res = await fetch(`/api/messages/${id}`, { method: "DELETE" });
      if (!res.ok) {
        toast("Could not delete that message");
        void load();
      }
    },
    [toast, load],
  );

  const onReact = useCallback(
    (id: string, emoji: string) => {
      setMessages((prev) =>
        prev
          ? prev.map((m) => {
              if (m.id !== id) return m;
              const existing = m.reactions.find((r) => r.emoji === emoji);
              let reactions;
              if (!existing) reactions = [...m.reactions, { emoji, count: 1, me: true }];
              else if (existing.me) {
                reactions = m.reactions
                  .map((r) => (r.emoji === emoji ? { ...r, me: false, count: r.count - 1 } : r))
                  .filter((r) => r.count > 0);
              } else {
                reactions = m.reactions.map((r) => (r.emoji === emoji ? { ...r, me: true, count: r.count + 1 } : r));
              }
              return { ...m, reactions };
            })
          : prev,
      );
      void fetch("/api/messages/react", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, emoji }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { message: MessageView } | null) => {
          if (data?.message) {
            setMessages((prev) => (prev ? prev.map((m) => (m.id === id ? data.message : m)) : prev));
          }
        })
        .catch(() => {});
    },
    [],
  );

  const onPin = useCallback(
    async (id: string, pinned: boolean) => {
      const res = await fetch(`/api/messages/${id}/pin`, { method: pinned ? "POST" : "DELETE" });
      if (res.ok) {
        const data = (await res.json()) as { message: MessageView };
        setMessages((prev) => (prev ? prev.map((m) => (m.id === id ? { ...m, pinned: data.message.pinned } : m)) : prev));
        toast(pinned ? "Message pinned" : "Message unpinned");
      } else {
        toast("You do not have permission to pin messages here.");
      }
    },
    [toast],
  );

  const onThread = useCallback(
    async (message: MessageView) => {
      const res = await fetch(`/api/messages/${message.id}/thread`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: message.text.slice(0, 48) || "New thread" }),
      });
      if (!res.ok) {
        toast("Could not create a thread here");
        return;
      }
      const data = (await res.json()) as { thread: Channel };
      await refresh();
      setThreadMap((prev) => ({ ...prev, [data.thread.id]: "" }));
      if (onCloseThread) {
        // already in a thread view; still open the new one
      }
      openThread(data.thread.id);
    },
    [openThread, refresh, toast, onCloseThread],
  );

  const authorOf = useCallback(
    (id: string): Member =>
      boot.members.find((m) => m.id === id) ?? { id, name: "Unknown", color: "#6b8afd", online: false },
    [boot.members],
  );

  const threadsInChannel = useMemo(
    () => boot.channels.filter((t) => t.type === "thread" && t.parentId === channel.id),
    [boot.channels, channel.id],
  );

  if (channel.type === "forum" && !embedded) {
    return <ForumView channel={channel} />;
  }

  if (channel.type === "voice" && !embedded) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="voice-view">
        <div className="flex min-h-0 flex-1 flex-col">
          <VoiceRoom channel={channel} />
        </div>
        <div
          className="flex h-[36%] min-h-[170px] shrink-0 flex-col border-t border-[var(--c-divider)] surface-chat"
          data-testid="voice-text-chat"
        >
          <p className="border-b border-[var(--c-divider)] px-4 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
            #{channel.name} text chat
          </p>
          <ChatArea channel={channel} embedded />
        </div>
      </div>
    );
  }

  const isDM = channel.guildId === null;
  const other = isDM
    ? boot.members.find((m) => m.id === (channel.recipientIds ?? []).find((id) => id !== boot.me))
    : null;
  const title = isDM
    ? channel.type === "group-dm"
      ? channel.name
      : other?.name ?? channel.name
    : `#${channel.name}`;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid={embedded ? "thread-chat-area" : "chat-area"}>
      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
          if (messages && messages.length > VIRTUAL_THRESHOLD) {
            const top = el.scrollTop;
            if (scrollRaf.current !== null) return;
            scrollRaf.current = requestAnimationFrame(() => {
              scrollRaf.current = null;
              setScrollPos((p) => (p.top === top ? p : { ...p, top }));
            });
          }
        }}
        data-testid="message-scroll"
        className="flex-1 overflow-y-auto py-2 scroll-thin"
      >
        {messages === null && (
          <div className="space-y-4 px-4 py-6" aria-busy>
            {[80, 60, 72, 50, 66].map((w, i) => (
              <div key={i} className="flex gap-4">
                <div className="skeleton h-10 w-10 rounded-full" />
                <div className="space-y-2">
                  <div className="skeleton h-3" style={{ width: w / 2 }} />
                  <div className="skeleton h-3" style={{ width: w * 2 }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {messages && messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--c-side)] text-3xl text-muted" aria-hidden>
              {isDM ? <AtSign size={28} /> : <Hash size={28} />}
            </div>
            <p className="text-xl font-semibold text-header">
              {isDM ? `@${title}` : `Welcome to #${channel.name}!`}
            </p>
            <p className="max-w-sm text-sm text-muted">
              {isDM
                ? `This is the beginning of your direct message history with ${title}.`
                : `This is the start of the #${channel.name} channel. ${channel.topic ? channel.topic : ""}`}
            </p>
          </div>
        )}

        {messages && messages.length > 0 && !embedded && (
          <div className="mb-2 px-4 pt-4">
            <div className="mb-1 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--c-side)] text-muted">
              {isDM ? <AtSign size={30} /> : <Hash size={30} />}
            </div>
            <p className="text-[28px] font-bold leading-tight text-header">{isDM ? `@${title}` : `Welcome to #${channel.name}!`}</p>
            {channel.topic && (
              <p className="text-sm text-muted">
                <Markdown text={channel.topic} members={boot.members} channels={boot.channels} />
              </p>
            )}
            <p className="mt-1 text-sm text-muted">This is the start of the {isDM ? "direct message history" : `#${channel.name} channel`}.</p>
          </div>
        )}

        {virtual && topPad > 0 && <div style={{ height: topPad }} aria-hidden data-testid="virtual-pad-top" />}
        {messages?.slice(virtual ? visStart : 0, virtual ? visEnd : undefined).map((m, sliceIdx) => {
          const i = virtual ? visStart + sliceIdx : sliceIdx;
          const prev = messages[i - 1];
          const newDay = !prev || dayKey(prev.ts) !== dayKey(m.ts);
          const compact =
            !!prev &&
            !newDay &&
            prev.authorId === m.authorId &&
            !m.replyToId &&
            new Date(m.ts).getTime() - new Date(prev.ts).getTime() < 5 * 60_000 &&
            m.kind !== "action" &&
            prev.kind !== "action";
          const author = authorOf(m.authorId);
          const replyToMsg = m.replyToId ? messages.find((x) => x.id === m.replyToId) ?? null : null;
          return (
            <div key={m.id} data-mid={m.id}>
              {newDay && (
                <div className="my-4 flex items-center gap-2 px-4" role="separator">
                  <span className="h-px flex-1 bg-[var(--c-divider)]" />
                  <span className="text-[11px] font-semibold text-muted">{dayLabel(m.ts)}</span>
                  <span className="h-px flex-1 bg-[var(--c-divider)]" />
                </div>
              )}
              <MessageItem
                message={m}
                author={author}
                compact={compact}
                meId={boot.me}
                replyTo={replyToMsg}
                onReact={onReact}
                onEdit={onEdit}
                onDelete={onDelete}
                onReply={(msg) => setReplyTo(msg)}
                onPin={onPin}
                onThread={onThread}
                onJumpToMessage={(id) => {
                  const el = document.getElementById(`msg-${id}`);
                  if (el) {
                    el.scrollIntoView({ block: "center" });
                    el.classList.add("bg-selected");
                    setTimeout(() => el.classList.remove("bg-selected"), 1500);
                  }
                }}
              />
            </div>
          );
        })}

        {virtual && bottomPad > 0 && <div style={{ height: bottomPad }} aria-hidden data-testid="virtual-pad-bottom" />}

        {threadsInChannel.length > 0 && !embedded && (
          <div className="mx-4 my-4 flex flex-wrap gap-2">
            {threadsInChannel.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => openThread(t.id)}
                className="rounded-lg border border-[var(--c-divider)] bg-[var(--c-side)] px-3 py-1.5 text-sm text-primary hover:bg-hover ring-accent"
              >
                Thread: {t.name}
              </button>
            ))}
          </div>
        )}

      </div>

      {typing.length > 0 && (
        <div className="flex items-center gap-2 px-4 py-1 text-[13px] text-muted" aria-live="polite" data-testid="typing-indicator">
          <span className="flex items-center gap-0.5">
            <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-current" />
            <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-current" />
            <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-current" />
          </span>
          <span>
            <strong style={{ color: typing[0].color }}>{typing[0].name}</strong>
            {typing.length > 1 ? ` and ${typing.length - 1} more` : ""} {typing.length > 1 ? "are" : "is"} typing…
          </span>
        </div>
      )}

      {channel.type === "thread" && channel.archived ? (
        <div className="flex flex-wrap items-center justify-center gap-2 border-t border-[var(--c-divider)] px-4 py-3 text-sm text-muted" data-testid="thread-archived">
          <span>This thread is archived. New messages are off.</span>
          {canChannel(channel.id, "MANAGE_THREADS") && (
            <button
              type="button"
              onClick={async () => {
                const res = await fetch(`/api/threads/${channel.id}/archive`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ archived: false }),
                });
                toast(res.ok ? "Thread unarchived" : "Could not unarchive the thread");
                if (res.ok) await refresh();
              }}
              className="rounded bg-input px-3 py-1 text-xs text-primary ring-accent"
            >
              Unarchive
            </button>
          )}
        </div>
      ) : channel.type === "announcement" ? null : (
        <MessageInput
          key={channel.id}
          channelId={channel.id}
          placeholder={`Message #${isDM ? title : channel.name}`}
          replyTo={replyTo}
          onCancelReply={() => setReplyTo(null)}
          onSent={onSent}
          onSendFailed={onSendFailed}
        />
      )}
      {embedded && onCloseThread && (
        <button type="button" onClick={onCloseThread} className="sr-only">
          Close thread
        </button>
      )}
    </div>
  );
}
