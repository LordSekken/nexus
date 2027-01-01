"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Paperclip, Plus, Send, Smile, X } from "@/components/icons";
import { useApp } from "@/components/AppContext";
import { EMOJIS, formatSize } from "@/lib/client";
import type { MessageView, AppCommandView } from "@/lib/types";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_ATTACHMENTS = 6;

type Attachment = {
  key: string;
  name: string;
  type: string;
  size: number;
  url?: string;
  thumbUrl?: string;
  width?: number;
  height?: number;
  progress: number;
  uploading: boolean;
  error?: string;
};

/** Draw a small JPEG preview for an image file (max 360px on the long side). */
async function makeThumb(file: File): Promise<{ blob: Blob; width: number; height: number } | null> {
  if (!file.type.startsWith("image/")) return null;
  let objectUrl = "";
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error("bad image"));
      im.src = objectUrl;
    });
    const scale = Math.min(1, 360 / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    return blob ? { blob, width: img.naturalWidth, height: img.naturalHeight } : null;
  } catch {
    return null;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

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
  const [stickerOpen, setStickerOpen] = useState(false);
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

  // Slowmode: countdown on the send box. Remembered per account+channel in this browser;
  // the server also answers 429 "Slowmode: wait Ns" and that resets the countdown.
  const slowmodeSec = channel?.slowmodeSec ?? 0;
  const canBypassSlow = canChannel(channelId, "MANAGE_MESSAGES");
  const slowKey = `nexus-slow-${boot.me}-${channelId}`;
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (slowmodeSec <= 0 || canBypassSlow) {
      setCooldownUntil(0);
      return;
    }
    try {
      const last = Number(localStorage.getItem(`nexus-slow-${boot.me}-${channelId}`) ?? 0);
      const until = last + slowmodeSec * 1000;
      setCooldownUntil(until > Date.now() ? until : 0);
    } catch {
      setCooldownUntil(0);
    }
  }, [channelId, slowmodeSec, canBypassSlow, boot.me]);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const iv = setInterval(() => {
      const n = Date.now();
      setNowMs(n);
      if (n >= cooldownUntil) {
        clearInterval(iv);
        setCooldownUntil(0);
      }
    }, 250);
    return () => clearInterval(iv);
  }, [cooldownUntil]);

  const slowRemaining = cooldownUntil > nowMs ? Math.ceil((cooldownUntil - nowMs) / 1000) : 0;

  function saveSlowStart(startMs: number, sec: number) {
    try {
      localStorage.setItem(`nexus-slow-${boot.me}-${channelId}`, String(startMs));
    } catch {
      /* private mode */
    }
    const now = Date.now();
    setNowMs(now);
    setCooldownUntil(now + sec * 1000);
  }
  const commands = useMemo(
    () => boot.commands.filter((c) => c.guildId === null || c.guildId === guildId),
    [boot.commands, guildId],
  );

  const appCommands = useMemo(
    () => (boot.appCommands ?? []).filter((c) => c.guildId === null || c.guildId === guildId),
    [boot.appCommands, guildId],
  );

  const trimmed = text.trim();
  const cmdMatch = /^\/([a-zA-Z0-9_-]*)$/.exec(trimmed);
  const commandMatches = cmdMatch
    ? [
        ...commands
          .filter((c) => c.name.startsWith(cmdMatch[1].toLowerCase()))
          .map((c) => ({ key: `c-${c.id}`, name: c.name, description: c.description || "Custom command", badge: "", hint: "" })),
        ...appCommands
          .filter((c) => c.name.startsWith(cmdMatch[1].toLowerCase()))
          .map((c) => ({
            key: `a-${c.id}`,
            name: c.name,
            description: c.description || "Bot command",
            badge: c.botName,
            hint:
              c.options.length > 0 && c.options.every((o) => o.type === "subcommand" || o.type === "subcommand_group")
                ? "<subcommand>"
                : c.options.map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`)).join(" "),
          })),
      ].slice(0, 8)
    : [];

  // Argument suggestions for bot commands: subcommand names, fixed choices, or the bot's own autocomplete.
  type ArgCtx = {
    key: string;
    command: string;
    subPath: string[];
    partial: string;
    done: string;
    subChoices?: string[];
    option?: AppCommandView["options"][number];
  };
  const argCtx = useMemo<ArgCtx | null>(() => {
    const m = /^\/([a-zA-Z0-9_-]+)\s+(.*)$/s.exec(trimmed);
    if (!m) return null;
    const app = appCommands.find((c) => c.name === m[1].toLowerCase());
    if (!app) return null;
    const parts = m[2].split(" ");
    const partialRaw = parts[parts.length - 1] ?? "";
    const partial = partialRaw.replace(/^["']/, "").toLowerCase();
    const doneBase = (n: number) => `/${app.name} ${parts.slice(0, n).join(" ")}`.trimEnd() + " ";
    const isSub = (o: AppCommandView["options"][number]) => o.type === "subcommand" || o.type === "subcommand_group";
    if (app.options.length > 0 && app.options.every(isSub)) {
      const first = (parts[0] ?? "").toLowerCase();
      const top = app.options.find((o) => o.name === first);
      if (!top) {
        return {
          key: `sub:${app.name}:${parts.length}:${partial}`,
          command: app.name,
          subPath: [],
          partial,
          done: doneBase(0),
          subChoices: app.options.map((o) => o.name).filter((n) => n.includes(partial)),
        };
      }
      if (top.type === "subcommand_group") {
        const subs = top.options ?? [];
        const second = (parts[1] ?? "").toLowerCase();
        const sub = parts.length >= 2 ? subs.find((o) => o.name === second) : undefined;
        if (!sub) {
          return {
            key: `sub:${app.name}:${top.name}:${parts.length}:${partial}`,
            command: app.name,
            subPath: [top.name],
            partial,
            done: `/${app.name} ${top.name} `,
            subChoices: subs.map((o) => o.name).filter((n) => n.includes(partial)),
          };
        }
        const defs = sub.options ?? [];
        const argIdx = parts.length - 3;
        const opt = defs[argIdx];
        if (!opt) return null;
        return {
          key: `opt:${app.name}:${top.name}:${sub.name}:${opt.name}:${partial}`,
          command: app.name,
          subPath: [top.name, sub.name],
          partial,
          done: `/${app.name} ${top.name} ${sub.name} ${parts.slice(2, 2 + argIdx).join(" ")}`.trimEnd() + " ",
          option: opt,
        };
      }
      const defs = top.options ?? [];
      const argIdx = parts.length - 2;
      const opt = defs[argIdx];
      if (!opt) return null;
      return {
        key: `opt:${app.name}:${top.name}:${opt.name}:${partial}`,
        command: app.name,
        subPath: [top.name],
        partial,
        done: `/${app.name} ${top.name} ${parts.slice(1, 1 + argIdx).join(" ")}`.trimEnd() + " ",
        option: opt,
      };
    }
    const idx = parts.length - 1;
    const opt = app.options[idx];
    if (!opt) return null;
    return {
      key: `opt:${app.name}:${opt.name}:${partial}`,
      command: app.name,
      subPath: [],
      partial,
      done: `/${app.name} ${parts.slice(0, idx).join(" ")}`.trimEnd() + " ",
      option: opt,
    };
  }, [trimmed, appCommands]);

  const remoteFor = argCtx?.option?.autocomplete && !argCtx.option.choices ? argCtx : null;
  const remoteKey = remoteFor?.key ?? "";
  const [remoteArgChoices, setRemoteArgChoices] = useState<{ key: string; values: string[] } | null>(null);
  useEffect(() => {
    if (!remoteKey || !remoteFor?.option) {
      setRemoteArgChoices(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const q = new URLSearchParams({
        name: remoteFor.command,
        option: remoteFor.option!.name,
        query: remoteFor.partial,
        guildId: guildId ?? "",
        subcommand: remoteFor.subPath.join(" "),
        channelId,
      });
      try {
        const res = await fetch(`/api/app-commands/autocomplete?${q.toString()}`);
        const data = (await res.json().catch(() => ({}))) as { choices?: string[] };
        if (!cancelled) setRemoteArgChoices({ key: remoteKey, values: res.ok ? data.choices ?? [] : [] });
      } catch {
        if (!cancelled) setRemoteArgChoices({ key: remoteKey, values: [] });
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remoteKey]);

  const argSuggestions: string[] = !argCtx
    ? []
    : argCtx.subChoices
      ? argCtx.subChoices
      : argCtx.option?.choices?.length
        ? argCtx.option.choices.filter((v) => v.toLowerCase().includes(argCtx.partial)).slice(0, 6)
        : argCtx.option?.autocomplete && remoteArgChoices?.key === argCtx.key
          ? remoteArgChoices.values.slice(0, 6)
          : [];
  const argCommandName = argCtx?.command ?? "";
  const argChoiceFor = argCtx?.subChoices ? (argCtx.subPath.length ? `${argCtx.subPath.join(" ")} · subcommand` : "subcommand") : argCtx?.option?.name ?? "";
  const argDone = argCtx?.done ?? "";

  function applyArgSuggestion(value: string) {
    setText(`${argDone}${/\s/.test(value) ? `"${value}"` : value} `);
    areaRef.current?.focus();
  }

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

  function updateAttachment(key: string, patch: Partial<Attachment>) {
    setAttachments((prev) => prev.map((a) => (a.key === key ? { ...a, ...patch } : a)));
  }

  async function uploadFile(file: File, key: string) {
    if (file.size > MAX_UPLOAD_BYTES) {
      const msg = `"${file.name}" is larger than 25 MB`;
      updateAttachment(key, { uploading: false, error: msg });
      toast(msg);
      return;
    }
    if (file.size === 0) {
      const msg = `"${file.name}" is empty`;
      updateAttachment(key, { uploading: false, error: msg });
      toast(msg);
      return;
    }
    const thumb = await makeThumb(file);
    if (thumb) updateAttachment(key, { width: thumb.width, height: thumb.height });
    const form = new FormData();
    form.append("file", file, file.name);
    form.append("channelId", channelId);
    if (thumb) form.append("thumb", thumb.blob, "thumb.jpg");

    await new Promise<void>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/files");
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) updateAttachment(key, { progress: Math.round((e.loaded / e.total) * 100) });
      };
      xhr.onload = () => {
        let data: { files?: Array<{ id: string; name: string; size: number; type: string; url: string; thumbUrl?: string }>; error?: string } = {};
        try {
          data = JSON.parse(xhr.responseText);
        } catch {
          data = {};
        }
        if (xhr.status >= 200 && xhr.status < 300 && data.files?.[0]) {
          const f = data.files[0];
          setAttachments((prev) =>
            prev.map((a) =>
              a.key === key
                ? { ...a, id: f.id, name: f.name, size: f.size, type: f.type, url: f.url, thumbUrl: f.thumbUrl, progress: 100, uploading: false }
                : a,
            ),
          );
        } else {
          const msg = data.error ?? `Upload failed (${xhr.status})`;
          updateAttachment(key, { uploading: false, error: msg });
          toast(`${file.name}: ${msg}`);
        }
        resolve();
      };
      xhr.onerror = () => {
        const msg = "Upload failed. Check your connection.";
        updateAttachment(key, { uploading: false, error: msg });
        toast(`${file.name}: ${msg}`);
        resolve();
      };
      xhr.send(form);
    });
  }

  function pickFiles(files: FileList | null) {
    if (!files) return;
    if (!canAttach) {
      toast("You do not have permission to attach files here.");
      return;
    }
    const room = Math.max(0, MAX_ATTACHMENTS - attachments.length);
    const picked = Array.from(files).slice(0, room);
    if (Array.from(files).length > room) toast(`You can attach up to ${MAX_ATTACHMENTS} files per message.`);
    for (const file of picked) {
      const key = `up-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      setAttachments((prev) => [
        ...prev,
        {
          key,
          name: file.name,
          type: file.type || "application/octet-stream",
          size: file.size,
          progress: 0,
          uploading: true,
        },
      ]);
      void uploadFile(file, key);
    }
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
    if (attachments.some((a) => a.uploading)) {
      setError("Wait for the upload to finish before sending.");
      return;
    }
    if (slowRemaining > 0) {
      setError(`Slowmode: wait ${slowRemaining}s`);
      return;
    }
    const ready = attachments.filter((a) => !a.error && a.url);
    if (!trimmed && ready.length === 0) return;
    if (!canSend) {
      setError("You do not have permission to send messages here.");
      return;
    }
    let outText = trimmed;
    let kind: "action" | undefined;
    if (!ready.length && trimmed.startsWith("/")) {
      const [rawCmd, ...rest] = trimmed.split(" ");
      const name = rawCmd.slice(1).toLowerCase();
      const appCmd = appCommands.find((c) => c.name === name);
      if (appCmd) {
        const res = await fetch("/api/app-commands/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channelId, name, args: rest.join(" ") }),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setError(data.error ?? "Command failed");
          return;
        }
        setText("");
        setAttachments([]);
        onCancelReply?.();
        return;
      }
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
    if (!outText && ready.length === 0) return;

    const sendAttachments = ready.map((a) => ({
      id: a.url!.split("/").pop()!,
      name: a.name,
      type: a.type,
      size: a.size,
      url: a.url!,
      ...(a.thumbUrl ? { thumbUrl: a.thumbUrl } : {}),
      ...(a.width ? { width: a.width } : {}),
      ...(a.height ? { height: a.height } : {}),
    }));
    const tempId = `tmp-${Date.now()}`;
    const optimistic: MessageView = {
      id: tempId,
      channelId,
      authorId: boot.me,
      text: outText,
      ts: new Date().toISOString(),
      kind,
      reactions: [],
      attachments: sendAttachments,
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
          attachments: sendAttachments.length ? sendAttachments : undefined,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        const slow = /Slowmode: wait (\d+)s/.exec(data.error ?? "");
        if (slow) {
          const wait = Number(slow[1]);
          saveSlowStart(Date.now() - Math.max(0, slowmodeSec - wait) * 1000, wait);
        }
        throw new Error(data.error ?? `status ${res.status}`);
      }
      const data = (await res.json()) as { message: MessageView };
      onSent(data.message, tempId);
      if (slowmodeSec > 0 && !canBypassSlow) saveSlowStart(Date.now(), slowmodeSec);
    } catch (e) {
      onSendFailed?.(tempId);
      setError(e instanceof Error ? e.message : "Failed to send message");
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (argSuggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlight((h) => (h + 1) % argSuggestions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlight((h) => (h - 1 + argSuggestions.length) % argSuggestions.length);
        return;
      }
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        applyArgSuggestion(argSuggestions[highlight % argSuggestions.length]);
        return;
      }
      if (e.key === "Escape") {
        setText("");
        return;
      }
    }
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
          {attachments.map((a) => (
            <div
              key={a.key}
              data-testid="pending-attachment"
              className={`flex items-center gap-2 rounded-md border px-2 py-1 text-xs ${a.error ? "border-[var(--c-dnd)] text-[var(--c-dnd)]" : "border-[var(--c-divider)] text-primary"} bg-[var(--c-side)]`}
            >
              {a.type.startsWith("image/") && a.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.thumbUrl || a.url} alt={a.name} loading="lazy" decoding="async" className="h-8 w-8 rounded object-cover" />
              ) : (
                <Paperclip size={14} />
              )}
              <span className="flex flex-col">
                <span className="max-w-[150px] truncate">{a.name}</span>
                {a.uploading && (
                  <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted" role="status" aria-label={`Uploading ${a.name}`}>
                    <span className="h-1 w-16 overflow-hidden rounded-full bg-[var(--c-rail)]">
                      <span className="block h-full rounded-full bg-[var(--c-accent)] transition-[width]" style={{ width: `${a.progress}%` }} />
                    </span>
                    {a.progress}%
                  </span>
                )}
                {a.error && <span className="text-[10px]">{a.error}</span>}
                {!a.uploading && !a.error && <span className="text-[10px] text-muted">{formatSize(a.size)}</span>}
              </span>
              <button
                type="button"
                aria-label={`Remove ${a.name}`}
                onClick={() => setAttachments((prev) => prev.filter((x) => x.key !== a.key))}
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
              key={c.key}
              type="button"
              role="option"
              aria-selected={i === highlight}
              data-testid={`command-option-${c.name}`}
              onMouseEnter={() => setHighlight(i)}
              onClick={() => applyCommand(c.name)}
              className={`flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-sm ${i === highlight ? "bg-selected" : ""}`}
            >
              <span className="font-medium text-accent">/{c.name}</span>
              {c.hint && <span className="shrink-0 text-[11px] text-muted">{c.hint}</span>}
              <span className="truncate text-xs text-muted">{c.description}</span>
              {c.badge && (
                <span className="ml-auto shrink-0 rounded bg-accent/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                  {c.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {argSuggestions.length > 0 && (
        <div
          className="mb-1 overflow-hidden rounded-lg border border-[var(--c-divider)] surface-float shadow-xl animate-pop"
          role="listbox"
          aria-label="Command arguments"
          data-testid="command-arg-suggestions"
        >
          <p className="border-b border-[var(--c-divider)] px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
            /{argCommandName} · {argChoiceFor}
          </p>
          {argSuggestions.map((v, i) => (
            <button
              key={v}
              type="button"
              role="option"
              aria-selected={i === highlight}
              data-testid={`arg-choice-${v}`}
              onMouseEnter={() => setHighlight(i)}
              onClick={() => applyArgSuggestion(v)}
              className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${i === highlight ? "bg-selected" : ""}`}
            >
              <span className="font-medium text-accent">{v}</span>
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

      {stickerOpen && guildId && (
        <div className="mb-1 ml-auto w-60 max-w-full rounded-xl border border-[var(--c-divider)] surface-float p-2 shadow-xl animate-pop" data-testid="sticker-picker">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Server stickers</p>
          <div className="grid max-h-44 grid-cols-4 gap-1 overflow-y-auto scroll-thin">
            {boot.stickers
              .filter((s) => s.guildId === guildId)
              .map((s) => (
                <button
                  key={s.id}
                  type="button"
                  title={s.name}
                  aria-label={`Send sticker ${s.name}`}
                  onClick={async () => {
                    setStickerOpen(false);
                    const res = await fetch("/api/messages", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ channelId, text: "", stickerId: s.id }),
                    });
                    const d = (await res.json().catch(() => ({}))) as { error?: string };
                    if (!res.ok) toast(d.error ?? "Could not send the sticker");
                  }}
                  className="rounded p-1 text-2xl hover:bg-hover"
                >
                  {s.emoji}
                </button>
              ))}
          </div>
        </div>
      )}
      {emojiOpen && (
        <div className="mb-1 rounded-lg border border-[var(--c-divider)] surface-float p-2 shadow-xl animate-pop">
          {recommendedEmojis(boot.emojis, guildId).length > 0 && (
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Server emoji</p>
          )}
          <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto scroll-thin" data-testid="emoji-picker-grid">
            {recommendedEmojis(boot.emojis, guildId).map((e) => (
              <button
                key={e.id}
                type="button"
                title={`:${e.name}:`}
                aria-label={`Insert :${e.name}:`}
                onClick={() => setText((t) => `${t}:${e.name}: `)}
                className="rounded p-1 text-lg hover:bg-hover"
              >
                {e.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={e.url} alt={`:${e.name}:`} className="h-6 w-6 object-contain" />
                ) : (
                  e.emoji
                )}
              </button>
            ))}
            <span className="mx-0.5 my-1 h-6 w-px bg-[var(--c-divider)]" aria-hidden />
            {EMOJIS.map((e) => (
              <button key={e} type="button" onClick={() => setText((t) => t + e)} className="rounded p-1 text-lg hover:bg-hover" aria-label={`Insert ${e}`}>
                {e}
              </button>
            ))}
          </div>
        </div>
      )}

      {slowRemaining > 0 && (
        <p
          className="mb-1 rounded-lg border border-[var(--c-divider)] bg-[var(--c-side)] px-3 py-1.5 text-xs text-muted"
          data-testid="slowmode-countdown"
          role="timer"
          aria-live="polite"
        >
          Slowmode: you can send again in <strong className="text-primary">{slowRemaining}s</strong>
        </p>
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
          placeholder={slowRemaining > 0 ? `Slowmode: ${slowRemaining}s` : placeholder}
          aria-label="Message input"
          disabled={!canSend || slowRemaining > 0}
          className="max-h-[180px] flex-1 resize-none bg-transparent py-1.5 text-[15px] text-primary outline-none placeholder:text-muted disabled:opacity-50 scroll-thin"
        />
        {guildId && boot.stickers.some((s) => s.guildId === guildId) && (
          <button
            type="button"
            onClick={() => {
              setEmojiOpen(false);
              setStickerOpen((v) => !v);
            }}
            className="rounded-full p-1.5 text-muted hover:text-primary ring-accent"
            aria-label="Sticker picker"
            aria-expanded={stickerOpen}
            data-testid="sticker-button"
          >
            <span aria-hidden className="text-base leading-none">🏷️</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setStickerOpen(false);
            setEmojiOpen((v) => !v);
          }}
          className="rounded-full p-1.5 text-muted hover:text-primary ring-accent"
          aria-label="Emoji picker"
          aria-expanded={emojiOpen}
        >
          <Smile size={20} />
        </button>
        {(trimmed || attachments.some((a) => !a.error && a.url)) && (
          <button
            type="button"
            onClick={() => void send()}
            disabled={!canSend || slowRemaining > 0 || attachments.some((a) => a.uploading)}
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

function recommendedEmojis(emojis: { id: string; guildId: string; name: string; emoji: string; url?: string }[], guildId: string | null) {
  return emojis.filter((e) => e.guildId === guildId).slice(0, 24);
}
