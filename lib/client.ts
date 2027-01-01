"use client";

import { initials, textOn } from "./avatar";
export { initials, textOn };

export type ApiResult<T = Record<string, unknown>> = { ok: boolean; status: number; data: T };

export async function api<T = Record<string, unknown>>(
  path: string,
  init?: { method?: string; body?: unknown; user?: string },
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method: init?.method ?? "GET",
      headers: {
        ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(init?.user ? { "X-Nexus-User": init.user } : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as T;
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: {} as T };
  }
}

export function timeLabel(ts: string): string {
  return new Date(ts).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export const DAY_MS = 86_400_000;

export function dayKey(ts: string): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function dayLabel(ts: string): string {
  const key = dayKey(ts);
  const today = dayKey(new Date().toISOString());
  if (key === today) return "Today";
  if (key === today - DAY_MS) return "Yesterday";
  return new Date(ts).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

export function shortTime(ts: string): string {
  const d = new Date(ts);
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? timeLabel(ts)
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export const EMOJIS = [
  "👍", "❤️", "😂", "🔥", "💜", "🙌", "💀", "✅", "🎉", "😭",
  "👀", "🤔", "😎", "🥲", "🚀", "👋", "💯", "🫡", "🤝", "🍿",
  "🏎️", "🎧", "☀️", "🌙", "⭐", "🟣", "🎯", "⚡", "🧠", "🛠️",
];

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function uploadDescription(name: string, type: string, dataUrl: string) {
  return { name, type: type || "application/octet-stream", size: Math.round((dataUrl.length * 3) / 4), url: dataUrl };
}
