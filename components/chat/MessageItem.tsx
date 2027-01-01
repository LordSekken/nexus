"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquare, MoreVertical, Pencil, Pin, Reply, SmilePlus, Trash, X } from "@/components/icons";
import Markdown from "@/components/Markdown";
import Avatar from "@/components/Avatar";
import { useApp } from "@/components/AppContext";
import { EMOJIS, formatSize, timeLabel } from "@/lib/client";
import type { Member, MessageView } from "@/lib/types";

type Props = {
  message: MessageView;
  author: Member;
  compact: boolean;
  meId: string;
  replyTo?: MessageView | null;
  onReact: (id: string, emoji: string) => void;
  onEdit: (id: string, text: string) => void;
  onDelete: (id: string) => void;
  onReply: (message: MessageView) => void;
  onPin: (id: string, pinned: boolean) => void;
  onThread: (message: MessageView) => void;
  onJumpToMessage?: (id: string) => void;
};

export default function MessageItem({
  message,
  author,
  compact,
  meId,
  replyTo,
  onReact,
  onEdit,
  onDelete,
  onReply,
  onPin,
  onThread,
  onJumpToMessage,
}: Props) {
  const { boot, openMenu, openProfile, selectChannel, toast, canChannel } = useApp();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.text);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [floatBox, setFloatBox] = useState<"forward" | "report" | null>(null);
  const [reportReason, setReportReason] = useState("spam");
  const [reportDetail, setReportDetail] = useState("");
  const [forwardTarget, setForwardTarget] = useState("");
  const pickerRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLTextAreaElement>(null);
  const mine = message.authorId === meId;
  const isAction = message.kind === "action";
  const canManage = canChannel(message.channelId, "MANAGE_MESSAGES");
  const canPin = canChannel(message.channelId, "PIN_MESSAGES");
  const msgChannel = boot.channels.find((c) => c.id === message.channelId);
  const canCrosspost = !!msgChannel && msgChannel.type === "announcement" && !message.crosspostedAt && !!msgChannel.guildId && (message.authorId === boot.me || canChannel(message.channelId, "MANAGE_MESSAGES"));
  const canThread = canChannel(message.channelId, "CREATE_THREADS");
  const canEdit = mine || canManage;
  const role = boot.roles
    .filter((r) => r.guildId === boot.channels.find((c) => c.id === message.channelId)?.guildId && r.memberIds.includes(author.id))
    .sort((a, b) => b.position - a.position)[0];
  const nameColor = message.webhookId ? message.authorColor : role?.color && role.color !== "#99aab5" ? role.color : "var(--c-header)";

  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) setPickerOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPickerOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pickerOpen]);

  useEffect(() => {
    if (!editing) return;
    const el = editRef.current;
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [editing]);

  function startEdit() {
    setDraft(message.text);
    setConfirmDelete(false);
    setEditing(true);
  }

  function saveEdit() {
    const next = draft.trim();
    if (!next || next === message.text) {
      setEditing(false);
      return;
    }
    onEdit(message.id, next);
    setEditing(false);
  }

  async function interact(customId: string, values?: Record<string, string>) {
    try {
      const res = await fetch("/api/interactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: message.id, customId, values }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast(d.error ?? "The bot did not accept that action");
      }
    } catch {
      toast("Network error");
    }
  }

  async function submitReport() {
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetType: "message", targetId: message.id, reason: reportReason, detail: reportDetail }),
      });
      const d = await res.json().catch(() => ({}));
      toast(res.ok ? "Report sent to the moderators" : d.error ?? "Could not send report");
      if (res.ok) setFloatBox(null);
    } catch {
      toast("Network error");
    }
  }

  async function submitForward() {
    if (!forwardTarget) return;
    try {
      const res = await fetch(`/api/messages/${message.id}/forward`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId: forwardTarget }),
      });
      const d = await res.json().catch(() => ({}));
      toast(res.ok ? "Message forwarded" : d.error ?? "Could not forward");
      if (res.ok) setFloatBox(null);
    } catch {
      toast("Network error");
    }
  }

  function openMessageMenu(x: number, y: number) {
    const items = [
      { label: "Reply", icon: <Reply size={15} />, onClick: () => onReply(message) },
      {
        label: "Add Reaction",
        icon: <SmilePlus size={15} />,
        onClick: () => setPickerOpen(true),
      },
      ...(canThread
        ? [{ label: "Create Thread", icon: <MessageSquare size={15} />, onClick: () => onThread(message) }]
        : []),
      ...(canPin
        ? [
            {
              label: message.pinned ? "Unpin Message" : "Pin Message",
              icon: <Pin size={15} />,
              onClick: () => onPin(message.id, !message.pinned),
            },
          ]
        : []),
      ...(canEdit
        ? [
            { label: "Edit Message", icon: <Pencil size={15} />, onClick: startEdit, dividerBefore: true },
            { label: "Delete Message", icon: <Trash size={15} />, danger: true, onClick: () => setConfirmDelete(true) },
          ]
        : []),
      ...(canCrosspost
        ? [
            {
              label: "Publish to Followers",
              onClick: async () => {
                const res = await fetch(`/api/messages/${message.id}/crosspost`, { method: "POST" });
                const data = (await res.json().catch(() => ({}))) as { delivered?: number; error?: string };
                if (res.ok) toast(data.delivered ? `Published to ${data.delivered} channel${data.delivered === 1 ? "" : "s"}` : "Published. No channels follow this announcement channel yet.");
                else toast(data.error ?? "Could not publish the message");
              },
            },
          ]
        : []),
      {
        label: "Forward Message",
        onClick: () => {
          setForwardTarget("");
          setFloatBox("forward");
        },
        dividerBefore: true,
      },
      {
        label: "Report Message",
        danger: true,
        onClick: () => {
          setReportReason("spam");
          setReportDetail("");
          setFloatBox("report");
        },
      },
      {
        label: "Copy Text",
        onClick: () => {
          void navigator.clipboard?.writeText(message.text).catch(() => {});
          toast("Message text copied");
        },
        dividerBefore: true,
      },
      {
        label: "Copy Message Link",
        onClick: () => {
          void navigator.clipboard?.writeText(`${window.location.origin}/#${message.channelId}/${message.id}`).catch(() => {});
          toast("Message link copied");
        },
      },
      {
        label: "Copy Message ID",
        onClick: () => {
          void navigator.clipboard?.writeText(message.id).catch(() => {});
          toast("Message ID copied");
        },
      },
    ];
    openMenu({ x, y, items });
  }

  return (
    <div
      id={`msg-${message.id}`}
      className={`msg-row group relative flex gap-4 px-4 ${compact ? "py-0.5" : "mt-4 py-0.5"} hover:bg-[color-mix(in_srgb,var(--c-text)_3%,transparent)] ${
        message.pinned ? "bg-[color-mix(in_srgb,var(--c-focus)_4%,transparent)]" : ""
      }`}
      onContextMenu={(e) => {
        e.preventDefault();
        openMessageMenu(e.clientX, e.clientY);
      }}
    >
      {replyTo && !compact && (
        <div className="pointer-events-none absolute left-16 top-0 flex h-4 w-8 items-end">
          <div className="mb-[-2px] h-4 w-5 rounded-tl-md border-l-2 border-t-2 border-[var(--c-divider)]" />
        </div>
      )}

      {!compact && !isAction && (
        <button
          type="button"
          onClick={() => openProfile(message.authorId)}
          className="mt-0.5 shrink-0 rounded-full ring-accent"
          aria-label={`${author.name} profile`}
        >
          <Avatar name={author.name} color={author.color} size={40} bot={author.bot || !!message.webhookId} />
        </button>
      )}
      {!compact && isAction && <div className="w-10 shrink-0" aria-hidden />}

      <div className="min-w-0 flex-1">
        {replyTo && (
          <div className="mb-0.5 flex items-center gap-1.5 text-[13px] text-muted">
            <Reply size={12} className="rotate-180" />
            <button
              type="button"
              onClick={() => onJumpToMessage?.(replyTo.id)}
              className="truncate hover:text-primary ring-accent"
            >
              {boot.members.find((m) => m.id === replyTo.authorId)?.name ?? "Unknown"} replied to{" "}
              {replyTo.text ? replyTo.text.slice(0, 60) : "a message"}
            </button>
          </div>
        )}
        {!compact && !isAction && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openProfile(message.authorId)}
              className="text-[15px] font-medium leading-[22px] hover:underline ring-accent"
              style={{ color: nameColor }}
            >
              {message.webhookId && message.authorName ? message.authorName : author.name}
            </button>
            {(author.bot || message.webhookId) && (
              <span className="rounded bg-accent px-1 text-[10px] font-semibold leading-4 text-white">BOT</span>
            )}
            <span className="text-[12px] text-muted" title={new Date(message.ts).toLocaleString()}>
              {timeLabel(message.ts)}
            </span>
            {message.pinned && (
              <span className="flex items-center gap-1 text-[11px] text-muted">
                <Pin size={11} /> Pinned
              </span>
            )}
            {message.editedAt && <span className="text-[11px] text-muted">(edited)</span>}
          </div>
        )}

        {isAction ? (
          <p className="text-[15px] italic text-muted">
            <span style={{ color: nameColor }}>{author.name}</span>{" "}
            <Markdown
              text={message.text}
              members={boot.members}
              channels={boot.channels}
              emojis={boot.emojis}
              onChannelClick={selectChannel}
            />
          </p>
        ) : editing ? (
          <div className="my-1 rounded-lg bg-input p-2">
            <textarea
              ref={editRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  saveEdit();
                }
                if (e.key === "Escape") setEditing(false);
              }}
              rows={2}
              aria-label="Edit message"
              className="w-full resize-none bg-transparent text-[15px] text-primary outline-none scroll-thin"
            />
            <div className="mt-1 flex items-center gap-2 text-xs">
              <span className="text-muted">escape to cancel • enter to save</span>
              <button type="button" onClick={() => setEditing(false)} className="ml-auto rounded px-2 py-1 text-primary hover:underline ring-accent">
                Cancel
              </button>
              <button type="button" onClick={saveEdit} className="rounded bg-accent px-2 py-1 font-medium text-white ring-accent">
                Save
              </button>
            </div>
          </div>
        ) : (
          <p className="whitespace-pre-wrap break-words text-[15px] leading-[22px] text-primary">
            {compact && (
              <span className="mr-2 hidden align-middle text-[11px] text-muted group-hover:inline-block">{timeLabel(message.ts)}</span>
            )}
            <Markdown
              text={message.text}
              members={boot.members}
              channels={boot.channels}
              emojis={boot.emojis}
              onChannelClick={selectChannel}
            />
          </p>
        )}

        {message.attachments.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-2">
            {message.attachments.map((a) =>
              a.type.startsWith("image/") && (a.url.startsWith("data:") || a.url.startsWith("http") || a.url.startsWith("/api/files/")) ? (
                <a key={a.id} href={a.url} target="_blank" rel="noreferrer" className="block max-w-full overflow-hidden rounded-lg border border-[var(--c-divider)] bg-[var(--c-rail)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={a.thumbUrl || a.url}
                    alt={a.name}
                    width={a.width}
                    height={a.height}
                    loading="lazy"
                    className="max-h-80 max-w-full object-contain"
                  />
                  <span className="block truncate px-2 py-1 text-[11px] text-muted">
                    {a.name} · {formatSize(a.size)}
                  </span>
                </a>
              ) : (a.type.startsWith("audio/") || a.type.startsWith("video/")) && a.url.startsWith("/api/files/") ? (
                <div key={a.id} className="flex max-w-full flex-col gap-1 rounded-lg border border-[var(--c-divider)] bg-[var(--c-side)] p-2">
                  {a.type.startsWith("video/") ? (
                    // eslint-disable-next-line jsx-a11y/media-has-caption
                    <video src={a.url} controls preload="metadata" className="max-h-80 max-w-full rounded" />
                  ) : (
                    // eslint-disable-next-line jsx-a11y/media-has-caption
                    <audio src={a.url} controls preload="metadata" className="max-w-full" />
                  )}
                  <a href={a.url} download={a.name} className="truncate text-xs font-medium text-accent hover:underline">
                    {a.name} <span className="text-muted">· {formatSize(a.size)}</span>
                  </a>
                </div>
              ) : (
                <a
                  key={a.id}
                  href={a.url && a.url.length > 8 ? a.url : "#"}
                  download={a.name}
                  className="flex items-center gap-2 rounded-lg border border-[var(--c-divider)] bg-[var(--c-side)] px-3 py-2 text-sm text-primary hover:bg-hover"
                >
                  <span className="truncate font-medium text-accent">{a.name}</span>
                  <span className="text-xs text-muted">{formatSize(a.size)}</span>
                </a>
              ),
            )}
          </div>
        )}

        {message.embeds.length > 0 && (
          <div className="mt-1 space-y-1">
            {message.embeds.map((e, i) =>
              e.type === "image" && e.image ? (
                <a key={i} href={e.url} target="_blank" rel="noreferrer" className="block max-w-md overflow-hidden rounded">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={e.image} alt={e.title ?? "embed"} loading="lazy" decoding="async" className="max-h-72 rounded object-contain" />
                </a>
              ) : e.type === "image" ? (
                <div key={i} className="max-w-md rounded border-l-4 border-[var(--c-accent)] bg-[var(--c-side)] p-2 text-sm">
                  <p className="text-xs text-muted">{e.site ?? "Image"}</p>
                  <a href={e.url} target="_blank" rel="noreferrer" className="break-all text-link hover:underline">
                    {e.title ?? e.url}
                  </a>
                </div>
              ) : (
                <div key={i} className="max-w-md rounded border-l-4 border-[var(--c-accent)] bg-[var(--c-side)] px-3 py-2">
                  {e.site && <p className="text-[12px] text-muted">{e.site}</p>}
                  <a href={e.url} target="_blank" rel="noreferrer" className="text-[15px] font-semibold text-link hover:underline">
                    {e.title ?? e.url}
                  </a>
                  {e.description && <p className="mt-0.5 text-sm text-primary">{e.description}</p>}
                </div>
              ),
            )}
          </div>
        )}

        {message.forwardedFrom && (
          <p className="mb-0.5 text-[11px] text-muted">
            Forwarded from #{message.forwardedFrom.channelName} · {message.forwardedFrom.authorName}
          </p>
        )}
        {message.ephemeralTo && (
          <p className="mb-0.5 text-[11px] text-muted" data-testid="ephemeral-tag">
            Only you can see this
          </p>
        )}
        {message.crosspostedFrom && (
          <p className="mb-0.5 text-[11px] text-muted" data-testid="crossposted-from">
            Announcement from #{message.crosspostedFrom.channelName}
          </p>
        )}
        {message.crosspostedAt && (
          <p className="mb-0.5 text-[11px] font-medium text-accent" data-testid="crossposted-tag">
            Published to followers
          </p>
        )}
        {message.stickerId && (() => {
          const st = boot.stickers.find((s) => s.id === message.stickerId);
          return st ? (
            <div className="mt-1 inline-flex flex-col items-center rounded-xl border border-[var(--c-divider)] bg-[var(--c-side)] px-4 py-3" data-testid="message-sticker">
              <span className="text-5xl">{st.emoji}</span>
              <span className="mt-1 text-xs text-muted">{st.name}</span>
            </div>
          ) : null;
        })()}
        {message.components && message.components.length > 0 && (
          <div className="mt-1.5 flex flex-col gap-1" data-testid="message-components">
            <div className="flex flex-wrap gap-1">
              {message.components.filter((c) => c.type === "button").map((c) => {
                const btn = c as Extract<NonNullable<MessageView["components"]>[number], { type: "button" }>;
                const cls =
                  btn.style === "primary"
                    ? "bg-accent text-white"
                    : btn.style === "success"
                      ? "bg-[var(--c-online)] text-white"
                      : btn.style === "danger"
                        ? "bg-danger text-white"
                        : "bg-[var(--c-side)] text-primary";
                return (
                  <button
                    key={btn.custom_id}
                    type="button"
                    disabled={btn.disabled}
                    onClick={() => void interact(btn.custom_id)}
                    data-component-id={btn.custom_id}
                    className={`rounded-lg px-3 py-1 text-sm font-medium ring-accent disabled:opacity-40 ${cls}`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
            {message.components.filter((c) => c.type === "select").map((c) => {
              const sel = c as Extract<NonNullable<MessageView["components"]>[number], { type: "select" }>;
              return (
                <select
                  key={sel.custom_id}
                  aria-label={sel.placeholder ?? "Choose an option"}
                  data-component-id={sel.custom_id}
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) void interact(sel.custom_id, { value: e.target.value });
                  }}
                  className="max-w-xs rounded-lg border border-[var(--c-divider)] bg-input px-2 py-1.5 text-sm text-primary ring-accent"
                >
                  <option value="">{sel.placeholder ?? "Choose an option"}</option>
                  {sel.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              );
            })}
          </div>
        )}
        {floatBox === "report" && (
          <div className="mt-1 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--c-divider)] surface-float px-3 py-2 text-sm animate-pop" data-testid="report-box">
            <select value={reportReason} onChange={(e) => setReportReason(e.target.value)} aria-label="Report reason" className="rounded bg-input px-2 py-1 text-sm">
              <option value="spam">Spam</option>
              <option value="harassment">Harassment</option>
              <option value="inappropriate">Inappropriate</option>
              <option value="impersonation">Impersonation</option>
              <option value="other">Other</option>
            </select>
            <input value={reportDetail} onChange={(e) => setReportDetail(e.target.value)} placeholder="What is wrong? (optional)" aria-label="Report detail" className="min-w-0 flex-1 rounded bg-input px-2 py-1 text-sm" />
            <button type="button" onClick={() => void submitReport()} className="rounded bg-danger px-2 py-1 text-xs font-medium">Send report</button>
            <button type="button" onClick={() => setFloatBox(null)} className="rounded px-2 py-1 text-xs text-muted">Cancel</button>
          </div>
        )}
        {floatBox === "forward" && (
          <div className="mt-1 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--c-divider)] surface-float px-3 py-2 text-sm animate-pop" data-testid="forward-box">
            <span>Forward to</span>
            <select value={forwardTarget} onChange={(e) => setForwardTarget(e.target.value)} aria-label="Forward target channel" className="rounded bg-input px-2 py-1 text-sm">
              <option value="">Choose a channel</option>
              {boot.channels
                .filter((c) => c.type !== "thread" && (c.type === "text" || c.type === "announcement" || c.type === "voice") && c.id !== message.channelId && canChannel(c.id, "SEND_MESSAGES"))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.guildId ? "#" : "@"}
                    {c.name}
                  </option>
                ))}
            </select>
            <button type="button" onClick={() => void submitForward()} disabled={!forwardTarget} className="rounded bg-accent px-2 py-1 text-xs font-medium text-white disabled:opacity-40">Forward</button>
            <button type="button" onClick={() => setFloatBox(null)} className="rounded px-2 py-1 text-xs text-muted">Cancel</button>
          </div>
        )}
        {confirmDelete && (
          <div className="mt-1 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--c-divider)] surface-float px-3 py-2 text-sm text-primary animate-pop">
            <span>Delete this message?</span>
            <button
              type="button"
              onClick={() => {
                setConfirmDelete(false);
                onDelete(message.id);
              }}
              className="rounded bg-danger px-2 py-1 text-xs font-medium"
              aria-label="Confirm delete"
            >
              Delete
            </button>
            <button type="button" onClick={() => setConfirmDelete(false)} className="rounded px-2 py-1 text-xs text-muted hover:text-primary" aria-label="Cancel delete">
              Cancel
            </button>
          </div>
        )}

        {(message.reactions.length > 0 || pickerOpen) && (
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {message.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={() => onReact(message.id, r.emoji)}
                aria-label={`${r.emoji} ${r.count} reactions${r.me ? ", including you" : ""}`}
                aria-pressed={r.me}
                className={`flex items-center gap-1 rounded-lg border px-2 py-0.5 text-sm ring-accent ${
                  r.me
                    ? "border-[var(--c-accent)] bg-accent-soft text-accent"
                    : "border-transparent bg-[var(--c-side)] text-muted hover:border-[var(--c-divider)]"
                }`}
              >
                <span>{r.emoji}</span>
                <span className="text-xs font-semibold tabular-nums">{r.count}</span>
              </button>
            ))}
            <div className="relative" ref={pickerRef}>
              <button
                type="button"
                onClick={() => setPickerOpen((v) => !v)}
                aria-label="Add reaction"
                className="flex items-center rounded-lg bg-[var(--c-side)] px-1.5 py-1 text-muted hover:text-primary ring-accent"
              >
                <SmilePlus size={15} />
              </button>
              {pickerOpen && (
                <div className="absolute bottom-full left-0 z-40 mb-2 w-64 rounded-lg border border-[var(--c-divider)] surface-float p-2 shadow-2xl animate-pop">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted">Pick a reaction</span>
                    <button type="button" onClick={() => setPickerOpen(false)} aria-label="Close emoji picker" className="text-muted hover:text-primary">
                      <X size={14} />
                    </button>
                  </div>
                  <div className="grid max-h-48 grid-cols-8 gap-0.5 overflow-y-auto scroll-thin">
                    {[...EMOJIS, ...boot.emojis.filter((e) => e.guildId === boot.channels.find((c) => c.id === message.channelId)?.guildId).map((e) => e.emoji)].map((e, i) => (
                      <button
                        key={`${e}-${i}`}
                        type="button"
                        onClick={() => {
                          onReact(message.id, e);
                          setPickerOpen(false);
                        }}
                        className="rounded p-1 text-lg hover:bg-hover"
                        aria-label={`React with ${e}`}
                      >
                        {e}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Hover actions */}
      <div className="msg-actions absolute -top-3 right-4 hidden items-center gap-0.5 rounded-lg border border-[var(--c-divider)] surface-float p-0.5 shadow md:flex">
        <div className="relative">
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="rounded p-1.5 text-muted hover:text-primary ring-accent"
            aria-label="Add reaction"
          >
            <SmilePlus size={16} />
          </button>
        </div>
        <button
          type="button"
          onClick={() => onReply(message)}
          className="rounded p-1.5 text-muted hover:text-primary ring-accent"
          aria-label="Reply"
        >
          <Reply size={16} />
        </button>
        <button
          type="button"
          onClick={() => onThread(message)}
          className="hidden rounded p-1.5 text-muted hover:text-primary ring-accent sm:block"
          aria-label="Create thread"
          disabled={!canThread}
        >
          <MessageSquare size={16} />
        </button>
        {canPin && (
          <button
            type="button"
            onClick={() => onPin(message.id, !message.pinned)}
            className={`hidden rounded p-1.5 ring-accent sm:block ${message.pinned ? "text-accent" : "text-muted hover:text-primary"}`}
            aria-label={message.pinned ? "Unpin message" : "Pin message"}
          >
            <Pin size={16} />
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            openMessageMenu(r.left, r.bottom);
          }}
          className="rounded p-1.5 text-muted hover:text-primary ring-accent"
          aria-label="More options"
        >
          <MoreVertical size={16} />
        </button>
      </div>
    </div>
  );
}
