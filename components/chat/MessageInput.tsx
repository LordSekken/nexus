"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Send, Smile } from "@/components/icons";
import type { Message } from "@/lib/types";

const EMOJIS = ["👍", "❤️", "😂", "🔥", "💜", "🙌", "💀", "✅", "🎉", "😭"];

const COMMANDS = [
  { name: "/shrug", desc: "Appends ¯\\_(ツ)_/¯" },
  { name: "/tableflip", desc: "Appends (╯°□°）╯︵ ┻━┻" },
  { name: "/flip", desc: "Flips a coin: Heads or Tails" },
  { name: "/me", desc: "Send an action message (italics)" },
] as const;

type Props = {
  channelId: string;
  placeholder?: string;
  onSent: (msg: Message, tempId: string) => void;
  onSendFailed: (tempId: string) => void;
};

export default function MessageInput({ channelId, placeholder = "Message", onSent, onSendFailed }: Props) {
  const [text, setText] = useState("");
  const [action, setAction] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  const trimmed = text.trim();
  const cmdQuery = action ? "" : trimmed.startsWith("/") ? trimmed.split(" ")[0].slice(1).toLowerCase() : "";
  const matches = cmdQuery
    ? COMMANDS.filter((c) => c.name.slice(1).startsWith(cmdQuery))
    : [];

  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [pickerOpen]);

  useEffect(() => {
    setHighlight(0);
  }, [text]);

  // Grow the textarea with content, up to 5 rows
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [text]);

  async function send() {
    if (!trimmed) return;
    let outText = trimmed;
    let kind: "text" | "action" | undefined = action ? "action" : undefined;

    if (!action && trimmed.startsWith("/")) {
      const [cmd, ...rest] = trimmed.split(" ");
      const name = cmd.toLowerCase();
      if (name === "/shrug") {
        outText = `${rest.join(" ")} ¯\\_(ツ)_/¯`.trim();
      } else if (name === "/tableflip") {
        outText = `${rest.join(" ")} (╯°□°）╯︵ ┻━┻`.trim();
      } else if (name === "/flip") {
        outText = Math.random() < 0.5 ? "Heads" : "Tails";
      } else if (name === "/me") {
        outText = rest.join(" ");
        kind = "action";
      } else {
        return; // unknown command: do nothing rather than send garbage
      }
    }
    if (!outText) return;

    const tempId = `tmp-${Date.now()}`;
    const optimistic: Message = {
      id: tempId,
      channelId,
      authorId: "me",
      text: outText,
      ts: new Date().toISOString(),
      kind,
      reactions: [],
    };
    onSent(optimistic, tempId);
    setText("");
    setAction(false);
    setError(false);

    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId, text: outText, kind }),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const data = (await res.json()) as { message: Message };
      onSent(data.message, tempId);
    } catch {
      onSendFailed(tempId);
      setError(true);
    }
  }

  function applyCommand(name: string) {
    if (name === "/me") {
      setAction(true);
      setText(text.replace(/^\s*\/\S*\s*/, ""));
    } else if (name === "/shrug") {
      setText(`${text.replace(/^\s*\/\S*/, "/shrug")} ¯\\_(ツ)_/¯`);
    } else if (name === "/tableflip") {
      setText(`${text.replace(/^\s*\/\S*/, "/tableflip")} (╯°□°）╯︵ ┻━┻`);
    } else if (name === "/flip") {
      setText("/flip");
    }
    areaRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (matches.length > 0) {
      // A fully typed command is executed by Enter; completion is only for
      // partial input or Tab.
      const exact = COMMANDS.some((c) => c.name === `/${cmdQuery}`);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlight((h) => (h + 1) % matches.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlight((h) => (h - 1 + matches.length) % matches.length);
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        applyCommand(matches[highlight].name);
        return;
      }
      if (e.key === "Enter" && !e.shiftKey && !exact) {
        e.preventDefault();
        applyCommand(matches[highlight].name);
        return;
      }
      if (e.key === "Escape") {
        setText(text.replace(/\/\S*$/, ""));
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  return (
    <div className="px-4 pb-4 pt-1">
      {error && (
        <p className="mb-1 text-xs text-red-400" role="alert">
          Failed to send — check your connection and try again.
        </p>
      )}
      {action && (
        <p className="mb-1 text-xs text-accent">
          Action mode — this message sends as italics.
        </p>
      )}

      {matches.length > 0 && (
        <div className="mb-1 overflow-hidden rounded-lg surface-panel border border-divider shadow-xl animate-pop">
          {matches.map((c, i) => (
            <button
              key={c.name}
              type="button"
              onClick={() => applyCommand(c.name)}
              className={`flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-sm ${
                i === highlight ? "bg-hover" : ""
              }`}
            >
              <span className="font-medium text-accent">{c.name}</span>
              <span className="truncate text-xs text-muted">{c.desc}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex items-end gap-1 rounded-xl bg-input px-2 py-1.5">
        <button
          type="button"
          className="rounded p-1.5 text-muted hover:text-primary ring-accent"
          aria-label="Attach"
        >
          <Plus size={18} />
        </button>
        <textarea
          ref={areaRef}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label="Message input"
          className="max-h-[120px] flex-1 resize-none bg-transparent py-1.5 text-sm text-primary outline-none placeholder:text-muted scroll-thin"
        />
        <div className="relative" ref={pickerRef}>
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="rounded p-1.5 text-muted hover:text-primary ring-accent"
            aria-label="Emoji"
          >
            <Smile size={18} />
          </button>
          {pickerOpen && (
            <div className="absolute bottom-full right-0 z-20 mb-2 grid grid-cols-5 gap-1 rounded-lg surface-panel border border-divider p-2 shadow-xl animate-pop">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => {
                    setText((t) => t + e);
                    setPickerOpen(false);
                    areaRef.current?.focus();
                  }}
                  className="rounded px-1.5 py-0.5 text-lg hover:bg-hover"
                  aria-label={`Insert ${e}`}
                >
                  {e}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => void send()}
          disabled={!trimmed}
          className="rounded-lg bg-accent p-2 disabled:opacity-40 ring-accent"
          aria-label="Send message"
        >
          <Send size={16} />
        </button>
      </div>
    </div>
  );
}
