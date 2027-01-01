"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil, SmilePlus, Trash } from "@/components/icons";
import type { Member, Message } from "@/lib/types";
import { initials, textOn } from "@/lib/avatar";

const EMOJIS = ["👍", "❤️", "😂", "🔥", "💜", "🙌", "💀", "✅", "🎉", "😭"];

function timeLabel(ts: string): string {
  return new Date(ts).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

type Props = {
  message: Message;
  author: Member;
  meId: string;
  compact: boolean;
  onReact: (id: string, emoji: string) => void;
  onEdit: (id: string, text: string) => void;
  onDelete: (id: string) => void;
};

export default function MessageItem({
  message,
  author,
  meId,
  compact,
  onReact,
  onEdit,
  onDelete,
}: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.text);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLTextAreaElement>(null);
  const mine = message.authorId === meId;

  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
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
    if (!next) return;
    onEdit(message.id, next);
    setEditing(false);
  }

  const bubble = mine ? "bubble-me" : "bubble-other";
  const isAction = message.kind === "action";

  return (
    <div className={`group relative flex gap-3 px-4 ${compact ? "py-0.5" : "pt-2 pb-0.5"} ${mine ? "flex-row-reverse" : ""}`}>
      {!compact && !isAction && (
        <div
          className="flex h-9 w-9 shrink-0 select-none items-center justify-center rounded-full text-xs font-semibold"
          style={{ backgroundColor: author.color, color: textOn(author.color) }}
          aria-hidden
        >
          {initials(author.name)}
        </div>
      )}
      {!compact && isAction && <div className="w-9 shrink-0" aria-hidden />}

      <div className={`flex min-w-0 flex-col ${mine ? "items-end" : "items-start"}`}>
        {!compact && (
          <div className="mb-0.5 flex items-center gap-2">
            <span className="text-sm font-medium text-primary">{author.name}</span>
            {author.bot && (
              <span className="rounded surface-panel px-1 text-[10px] font-semibold leading-4 text-muted">
                BOT
              </span>
            )}
            <span className="text-xs text-muted">{timeLabel(message.ts)}</span>
            {message.editedAt && (
              <span className="text-[10px] text-muted">(edited)</span>
            )}
          </div>
        )}

        {isAction ? (
          <p className="text-sm italic text-muted">
            <span style={{ color: author.color }}>{author.name}</span> {message.text}
          </p>
        ) : editing ? (
          <div className={`${bubble} w-full max-w-[75%] min-w-[14rem] rounded-xl px-3 py-2`}>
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
              className="w-full resize-none bg-transparent text-sm text-primary outline-none scroll-thin"
            />
            <div className="mt-1 flex justify-end gap-1">
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Cancel edit"
                className="rounded px-2 py-0.5 text-xs text-primary hover:opacity-80 ring-accent"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEdit}
                aria-label="Save edit"
                className="rounded bubble-me border border-[var(--c-accent)] px-2 py-0.5 text-xs font-medium text-primary ring-accent"
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <div className={`${bubble} max-w-[75%] rounded-xl px-3.5 py-2`}>
            <p className="whitespace-pre-wrap break-words text-sm text-primary">{message.text}</p>
          </div>
        )}

        {confirmDelete && (
          <div className="mt-1 flex items-center gap-2 rounded-lg border border-divider surface-panel px-2 py-1 text-xs text-primary animate-pop">
            <span>Delete this message?</span>
            <button
              type="button"
              onClick={() => onDelete(message.id)}
              aria-label="Confirm delete"
              className="rounded px-2 py-0.5 font-medium text-white ring-accent"
              style={{ background: "#b3261e" }}
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              aria-label="Cancel delete"
              className="rounded px-2 py-0.5 text-muted hover:text-primary ring-accent"
            >
              Cancel
            </button>
          </div>
        )}

        {message.reactions.length > 0 && (
          <div className={`mt-1 flex flex-wrap gap-1 ${mine ? "justify-end" : ""}`}>
            {message.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={() => onReact(message.id, r.emoji)}
                className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ring-accent ${
                  r.me
                    ? "bubble-me border-[var(--c-accent)] text-primary"
                    : "border-divider surface-panel text-muted"
                }`}
                aria-label={`${r.emoji} ${r.count} reactions`}
              >
                <span>{r.emoji}</span>
                <span className="tabular-nums">{r.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={`absolute top-1 ${mine ? "left-2" : "right-2"} flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100`}>
        {mine && !editing && !isAction && (
          <>
            <button
              type="button"
              onClick={startEdit}
              className="rounded-full surface-panel p-1.5 text-muted shadow hover:text-primary ring-accent"
              aria-label="Edit message"
            >
              <Pencil size={14} />
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete((v) => !v)}
              className="rounded-full surface-panel p-1.5 text-muted shadow hover:text-primary ring-accent"
              aria-label="Delete message"
            >
              <Trash size={14} />
            </button>
          </>
        )}
        <div className="relative" ref={pickerRef}>
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="rounded-full surface-panel p-1.5 text-muted shadow hover:text-primary ring-accent"
            aria-label="Add reaction"
          >
            <SmilePlus size={14} />
          </button>
          {pickerOpen && (
            <div className={`absolute z-20 mt-1 flex gap-1 rounded-lg surface-panel border border-divider p-1.5 shadow-xl animate-pop ${mine ? "right-0" : "left-0"}`}>
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => {
                    onReact(message.id, e);
                    setPickerOpen(false);
                  }}
                  className="rounded px-1 py-0.5 text-base hover:bg-hover"
                  aria-label={`React with ${e}`}
                >
                  {e}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
