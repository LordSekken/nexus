"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Paperclip, Plus, Send, Smile, X } from "@/components/icons";
import { useApp } from "@/components/AppContext";
import { EMOJIS } from "@/lib/client";
import type { MessageView } from "@/lib/types";

type Attachment = { name: string; type: string; size: number; url: string };

type Props = {
  channelId: string;
  placeholder?: string;
  replyTo?: MessageView | null;
  onCancelReply?: () => void;
  onSent: (msg: MessageView, tempId: string) => void;
  onSendFailed?: (tempId: string) => void;
};

export default function MessageInput({ channelId, placeholder = "Message", replyTo, onCancelReply, onSent, onSendFailed }: Props) {
  const { boot, canChannel, toast, selectChannel } = useApp();
  const [text, setText] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);

  const channel = boot.channels.find((c) => c.id === channelId);
  const guildId = channel?.guildId ?? null;
  const canSend = canChannel(channelId, "SEND_MESSAGES");
  const canAttach = canChannel(channelId, "ATTACH_FILES");
  const commands = useMemo(
    () => boot.commands.filter((c) => c.guildId === null || c.guildId === guildId),
    [boot.commands, guildId],
  );

  const trimmed = text.trim();
  const cmdMatch = /^\/([a-zA-Z0-9_-]*)$/.exec(trimmed);
  const commandMatches = cmdMatch
    ? commands.filter((c) => c.name.startsWith(cmdMatch[1].toLowerCase())).slice(0, 8)
    : [];

  const mentionQuery = /(?:^|\s)@([a-zA-Z0-9_]*)$/.exec(text);
  const mentionMatches = mentionQuery
    ? boot.members
        .filter((m) => m.id !== boot.me && m.name.toLowerCase().startsWith(mentionQuery[1].toLowerCase()))
        .slice(0, 6)
    : [];

  useEffect(() => {
    setHighlight(0);
  }, [text]);

  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text]);

  function pingTyping() {
    const now = Date.now();
    if (now - lastTyping.current > 3500) {
      lastTyping.current = now;
      void fetch(`/api/channels/${channelId}/typing`, { method: "POST" }).catch(() => {});
    }
  }

  function pickFiles(files: FileList | null) {
    if (!files) return;
    if (!canAttach) {
      toast("You do not have permission to attach files here.");
      return;
    }
    Array.from(files)
      .slice(0, 6)
      .forEach((file) => {
        if (file.size > 2_000_000) {
          toast(`${file.name} is larger than 2 MB.`);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const url = String(reader.result ?? "");
          setAttachments((prev) => [...prev, { name: file.name, type: file.type || "application/octet-stream", size: file.size, url }]);
        };
        reader.readAsDataURL(file);
      });
    if (fileRef.current) fileRef.current.value = "";
  }

  function applyCommand(name: string) {
    setText((t) => `/${name} `);
    areaRef.current?.focus();
  }

  function applyMention(name: string, id: string) {
    setText((t) => t.replace(/@([a-zA-Z0-9_]*)$/, `<@${id}> `));
    areaRef.current?.focus();
  }

  async function send() {
    if (error) setError(null);
    if (!trimmed && attachments.length === 0) return;
    if (!canSend) {
      setError("You do not have permission to send messages here.");
      return;
    }
    let outText = trimmed;
    let kind: "action" | undefined;
    if (!attachments.length && trimmed.startsWith("/")) {
      const [rawCmd, ...rest] = trimmed.split(" ");
      const name = rawCmd.slice(1).toLowerCase();
      const cmd = commands.find((c) => c.name === name);
      if (!cmd) {
        setError(`Unknown command: /${name}`);
        return;
      }
      const res = await fetch("/api/commands/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, args: rest.join(" "), channelId }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Command failed");
        return;
      }
      const data = (await res.json()) as { text: string; kind?: "action" };
      outText = data.text;
      kind = data.kind;
      if (!outText) return;
    }
    if (!outText && attachments.length === 0) return;

    const tempId = `tmp-${Date.now()}`;
    const optimistic: MessageView = {
      id: tempId,
      channelId,
      authorId: boot.me,
      text: outText,
      ts: new Date().toISOString(),
      kind,
      reactions: [],
      attachments: attachments.map((a, i) => ({ id: `tmp-att-${i}`, ...a })),
      embeds: [],
      mentions: [],
      replyToId: replyTo?.id,
    };
    onSent(optimistic, tempId);
    setText("");
    setAttachments([]);
    onCancelReply?.();

    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId,
          text: outText,
          kind,
          replyToId: replyTo?.id,
          attachments: attachments.length ? attachments : undefined,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `status ${res.status}`);
      }
      const data = (await res.json()) as { message: MessageView };
      onSent(data.message, tempId);
    } catch (e) {
      onSendFailed?.(tempId);
      setError(e instanceof Error ? e.message : "Failed to send message");
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (commandMatches.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlight((h) => (h + 1) % commandMatches.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlight((h) => (h - 1 + commandMatches.length) % commandMatches.length);
        return;
      }
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        applyCommand(commandMatches[highlight].name);
        return;
      }
      if (e.key === "Escape") {
        setText("");
        return;
      }
    }
    if (mentionMatches.length > 0 && e.key === "Enter" && !e.shiftKey && !trimmed.startsWith("/")) {
      e.preventDefault();
      applyMention(mentionMatches[highlight].name, mentionMatches[highlight].id);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  const replyAuthor = replyTo ? boot.members.find((m) => m.id === replyTo.authorId) : null;

  return (
    <div className="px-4 pb-4 pt-1 max-md:pb-2 max-md:pl-2 max-md:pr-2">
      {error && (
        <p className="mb-1 rounded bg-danger-soft px-2 py-1 text-xs" role="alert">
          {error}
        </p>
      )}
      {!canSend && (
        <p className="mb-1 text-xs text-muted">You do not have permission to send messages in this channel.</p>
      )}

      {replyTo && (
        <div className="flex items-center gap-2 rounded-t-lg bg-[var(--c-side)] px-3 py-1.5 text-xs text-muted">
          <span>Replying to</span>
          <span className="font-semibold" style={{ color: replyAuthor?.color }}>
            {replyAuthor?.name ?? "Unknown"}
          </span>
          <span className="min-w-0 flex-1 truncate">{replyTo.text}</span>
          <button type="button" onClick={onCancelReply} aria-label="Cancel reply" className="text-muted hover:text-primary">
            <X size={14} />
          </button>
        </div>
      )}

      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 border-x border-t border-[var(--c-divider)] bg-[var(--c-chat)] px-3 py-2">
          {attachments.map((a, i) => (
            <div key={i} className="flex items-center gap-2 rounded-md border border-[var(--c-divider)] bg-[var(--c-side)] px-2 py-1 text-xs text-primary">
              {a.type.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.url} alt={a.name} className="h-8 w-8 rounded object-cover" />
              ) : (
                <Paperclip size={14} />
              )}
              <span className="max-w-[140px] truncate">{a.name}</span>
              <button
                type="button"
                aria-label={`Remove ${a.name}`}
                onClick={() => setAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                className="text-muted hover:text-primary"
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {commandMatches.length > 0 && (
        <div className="mb-1 overflow-hidden rounded-lg border border-[var(--c-divider)] surface-float shadow-xl animate-pop" role="listbox" aria-label="Slash commands">
          <p className="border-b border-[var(--c-divider)] px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
            Commands
          </p>
          {commandMatches.map((c, i) => (
            <button
              key={c.id}
              type="button"
              role="option"
              aria-selected={i === highlight}
              onMouseEnter={() => setHighlight(i)}
              onClick={() => applyCommand(c.name)}
              className={`flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-sm ${i === highlight ? "bg-selected" : ""}`}
            >
              <span className="font-medium text-accent">/{c.name}</span>
              <span className="truncate text-xs text-muted">{c.description || "Custom command"}</span>
            </button>
          ))}
        </div>
      )}

      {mentionMatches.length > 0 && commandMatches.length === 0 && !trimmed.startsWith("/") && (
        <div className="mb-1 overflow-hidden rounded-lg border border-[var(--c-divider)] surface-float shadow-xl animate-pop" role="listbox" aria-label="Members">
          {mentionMatches.map((m, i) => (
            <button
              key={m.id}
              type="button"
              role="option"
              aria-selected={i === highlight}
              onMouseEnter={() => setHighlight(i)}
              onClick={() => applyMention(m.name, m.id)}
              className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${i === highlight ? "bg-selected" : ""}`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />
              <span className="font-medium" style={{ color: m.color }}>
                {m.name}
              </span>
              {m.bot && <span className="rounded bg-accent px-1 text-[10px] font-semibold text-white">BOT</span>}
            </button>
          ))}
        </div>
      )}

      {emojiOpen && (
        <div className="mb-1 rounded-lg border border-[var(--c-divider)] surface-float p-2 shadow-xl animate-pop">
          {recommendedEmojis(boot.emojis, guildId).length > 0 && (
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Server emoji</p>
          )}
          <div className="flex flex-wrap gap-1">
            {recommendedEmojis(boot.emojis, guildId).map((e) => (
              <button key={e.id} type="button" title={`:${e.name}:`} onClick={() => setText((t) => `${t}:${e.name}: `)} className="rounded p-1 text-lg hover:bg-hover">
                {e.emoji}
              </button>
            ))}
            {EMOJIS.map((e) => (
              <button key={e} type="button" onClick={() => setText((t) => t + e)} className="rounded p-1 text-lg hover:bg-hover" aria-label={`Insert ${e}`}>
                {e}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={`flex items-end gap-1 bg-input px-3 py-2 ${replyTo || attachments.length ? "rounded-b-lg" : "rounded-lg"} max-md:px-2`}>
        <input
          ref={fileRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => pickFiles(e.target.files)}
          aria-label="Attach files"
        />
        <button
          type="button"
          onClick={() => (canAttach ? fileRef.current?.click() : toast("You do not have permission to attach files here."))}
          className="rounded-full p-1.5 text-muted hover:text-primary ring-accent"
          aria-label="Attach files"
          title="Attach files"
        >
          <Plus size={20} />
        </button>
        <textarea
          ref={areaRef}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            pingTyping();
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label="Message input"
          disabled={!canSend}
          className="max-h-[180px] flex-1 resize-none bg-transparent py-1.5 text-[15px] text-primary outline-none placeholder:text-muted disabled:opacity-50 scroll-thin"
        />
        <button
          type="button"
          onClick={() => setEmojiOpen((v) => !v)}
          className="rounded-full p-1.5 text-muted hover:text-primary ring-accent"
          aria-label="Emoji picker"
          aria-expanded={emojiOpen}
        >
          <Smile size={20} />
        </button>
        {trimmed && (
          <button
            type="button"
            onClick={() => void send()}
            disabled={!canSend}
            className="rounded-lg bg-accent p-2 text-white disabled:opacity-40 ring-accent"
            aria-label="Send message"
          >
            <Send size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

function recommendedEmojis(emojis: { id: string; guildId: string; name: string; emoji: string }[], guildId: string | null) {
  return emojis.filter((e) => e.guildId === guildId).slice(0, 8);
}
