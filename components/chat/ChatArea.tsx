"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Channel, Member, Message } from "@/lib/types";
import MessageItem from "./MessageItem";
import MessageInput from "./MessageInput";
import { AtSign } from "@/components/icons";

const DAY_MS = 86_400_000;

function dayKey(ts: string): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function dayLabel(ts: string): string {
  const key = dayKey(ts);
  const today = dayKey(new Date().toISOString());
  if (key === today) return "Today";
  if (key === today - DAY_MS) return "Yesterday";
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

type Props = {
  channel: Channel;
  members: Member[];
  meId: string;
};

export default function ChatArea({ channel, members, meId }: Props) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    setMessages(null);
    fetch(`/api/messages?channelId=${encodeURIComponent(channel.id)}`)
      .then((r) => r.json())
      .then((data: { messages: Message[] }) => {
        if (alive) setMessages(data.messages);
      })
      .catch(() => {
        if (alive) setMessages([]);
      });
    return () => {
      alive = false;
    };
  }, [channel.id]);

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    if (messages) scrollToBottom();
  }, [messages, scrollToBottom]);

  const onSent = useCallback((msg: Message, tempId: string) => {
    setMessages((prev) => {
      if (!prev) return prev;
      const withoutTemp = prev.filter((m) => m.id !== tempId);
      // The server echo may already be present (e.g. dedupe) — replace by id
      const cleaned = withoutTemp.filter((m) => m.id !== msg.id);
      return [...cleaned, msg].sort((a, b) => a.ts.localeCompare(b.ts));
    });
  }, []);

  const onSendFailed = useCallback((tempId: string) => {
    setMessages((prev) => (prev ? prev.filter((m) => m.id !== tempId) : prev));
  }, []);

  const onEdit = useCallback(async (id: string, text: string) => {
    setMessages((prev) =>
      prev
        ? prev.map((m) =>
            m.id === id ? { ...m, text, editedAt: new Date().toISOString() } : m,
          )
        : prev,
    );
    const res = await fetch(`/api/messages/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (res.ok) {
      const data = (await res.json()) as { message: Message };
      setMessages((prev) =>
        prev ? prev.map((m) => (m.id === id ? data.message : m)) : prev,
      );
    }
  }, []);

  const onDelete = useCallback(async (id: string) => {
    setMessages((prev) => (prev ? prev.filter((m) => m.id !== id) : prev));
    await fetch(`/api/messages/${id}`, { method: "DELETE" });
  }, []);

  const onReact = useCallback(
    (id: string, emoji: string) => {
      setMessages((prev) => {
        if (!prev) return prev;
        return prev.map((m) => {
          if (m.id !== id) return m;
          const existing = m.reactions.find((r) => r.emoji === emoji);
          let reactions;
          if (!existing) {
            reactions = [...m.reactions, { emoji, count: 1, me: true }];
          } else if (existing.me) {
            const next = m.reactions
              .map((r) =>
                r.emoji === emoji ? { ...r, me: false, count: r.count - 1 } : r,
              )
              .filter((r) => r.count > 0);
            reactions = next;
          } else {
            reactions = m.reactions.map((r) =>
              r.emoji === emoji ? { ...r, me: true, count: r.count + 1 } : r,
            );
          }
          return { ...m, reactions };
        });
      });
      fetch("/api/messages/react", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, emoji }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { message: Message } | null) => {
          if (data?.message) {
            setMessages((prev) =>
              prev
                ? prev.map((m) => (m.id === id ? data.message : m))
                : prev,
            );
          }
        })
        .catch(() => {
          /* keep optimistic state */
        });
    },
    [],
  );

  if (!messages) {
    return (
      <div className="flex-1 space-y-4 overflow-hidden px-4 py-6" aria-busy>
        {[80, 60, 72, 50, 66].map((w, i) => (
          <div key={i} className="flex gap-3">
            <div className="skeleton h-9 w-9 rounded-full" />
            <div className="space-y-2">
              <div className="skeleton h-3" style={{ width: w / 2 }} />
              <div className="skeleton h-3" style={{ width: w * 2 }} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const authorOf = (id: string): Member =>
    members.find((m) => m.id === id) ?? {
      id,
      name: "Unknown",
      color: "#6b8afd",
      online: false,
    };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="flex-1 overflow-y-auto py-4 scroll-thin">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <div
              className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-2xl font-bold"
              aria-hidden
            >
              {channel.dm ? <AtSign size={28} /> : "#"}
            </div>
            <p className="text-lg font-semibold text-primary">
              {channel.dm ? `@${channel.name}` : `Welcome to #${channel.name}`}
            </p>
            <p className="text-sm text-muted">
              {channel.dm
                ? `This is the beginning of your direct messages with ${channel.name}.`
                : channel.topic}
            </p>
            {!channel.dm && (
              <p className="text-sm text-muted">This is the start of the channel.</p>
            )}
          </div>
        )}

        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || dayKey(prev.ts) !== dayKey(m.ts);
          const compact =
            !!prev &&
            !newDay &&
            prev.authorId === m.authorId &&
            new Date(m.ts).getTime() - new Date(prev.ts).getTime() < 5 * 60_000 &&
            m.kind !== "action" &&
            prev.kind !== "action";
          const author = authorOf(m.authorId);
          return (
            <div key={m.id} className="animate-pop">
              {newDay && (
                <div className="my-4 flex items-center gap-3 px-4" role="separator">
                  <span className="h-px flex-1 bg-[var(--c-divider)]" />
                  <span className="rounded-full border border-divider px-3 py-0.5 text-xs font-medium text-muted surface-panel">
                    {dayLabel(m.ts)}
                  </span>
                  <span className="h-px flex-1 bg-[var(--c-divider)]" />
                </div>
              )}
              <MessageItem
                message={m}
                author={author}
                meId={meId}
                compact={compact}
                onReact={onReact}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            </div>
          );
        })}
      </div>

      <MessageInput
        key={channel.id}
        channelId={channel.id}
        placeholder={`Message ${channel.dm ? "@" : "#"}${channel.name}`}
        onSent={onSent}
        onSendFailed={onSendFailed}
      />
    </div>
  );
}
