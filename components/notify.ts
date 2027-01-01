"use client";

import type { Notification as NexusNotification } from "@/lib/types";

let audioCtx: AudioContext | null = null;

function getAudio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtx) audioCtx = new Ctor();
    if (audioCtx.state === "suspended") void audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch {
    return null;
  }
}

/** Small WebAudio chime; no audio files needed. Different notes for mentions and DMs. */
export function playPing(kind: "mention" | "reply" | "dm" = "mention"): void {
  const ctx = getAudio();
  if (!ctx) return;
  try {
    const notes = kind === "dm" ? [659, 880] : [784, 988];
    let t = ctx.currentTime + 0.02;
    for (const freq of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.14, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
      t += 0.13;
    }
  } catch {
    /* audio blocked before a user gesture */
  }
}

export type NotifyPermission = NotificationPermission | "unsupported";

export function notificationPermission(): NotifyPermission {
  if (typeof window === "undefined" || typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotifyPermission> {
  if (typeof window === "undefined" || typeof Notification === "undefined") return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/** Show a desktop notification; clicking it focuses the tab and jumps to the message. */
export function showDesktopNotification(n: NexusNotification): void {
  if (typeof window === "undefined" || typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  try {
    const title =
      n.kind === "dm" ? "New direct message" : n.kind === "mention" ? "You were mentioned" : "New reply";
    const note = new Notification(`Nexus · ${title}`, {
      body: n.text.slice(0, 180),
      tag: `nexus-${n.channelId}`,
      icon: "/icons/icon-192.png",
      silent: true,
    });
    note.onclick = () => {
      window.focus();
      window.dispatchEvent(
        new CustomEvent("nexus:goto", { detail: { channelId: n.channelId, messageId: n.messageId } }),
      );
      note.close();
    };
  } catch {
    /* some browsers only allow notifications from a service worker */
  }
}

export function updateUnreadTitle(count: number, badgeOn: boolean): void {
  if (typeof document === "undefined") return;
  document.title = badgeOn && count > 0 ? `(${count > 99 ? "99+" : count}) Nexus` : "Nexus";
}
