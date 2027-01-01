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

/** Built-in notification tones (WebAudio, no audio files). */
export type SoundTone = "chime" | "pop" | "bell" | "drop" | "none";

const TONES: Record<Exclude<SoundTone, "none">, { wave: OscillatorType; notes: Array<[number, number, number]> }> = {
  // [frequency Hz, start offset s, length s]
  chime: { wave: "sine", notes: [[784, 0, 0.22], [988, 0.13, 0.22]] },
  pop: { wave: "triangle", notes: [[420, 0, 0.09]] },
  bell: { wave: "triangle", notes: [[880, 0, 0.5], [1320, 0.01, 0.35]] },
  drop: { wave: "sine", notes: [[880, 0, 0.2], [587, 0.14, 0.3]] },
};

/** Small WebAudio ping; no audio files needed. Tone and volume come from notification settings. */
export function playPing(kind: "mention" | "reply" | "dm" = "mention", tone: string = "chime", volume: number = 70): void {
  const ctx = getAudio();
  if (!ctx) return;
  const id = (tone in TONES ? tone : tone === "none" ? "none" : "chime") as SoundTone;
  if (id === "none") return;
  const vol = Math.max(0, Math.min(100, Number.isFinite(volume) ? volume : 70)) / 100;
  if (vol <= 0) return;
  try {
    const spec = TONES[id as Exclude<SoundTone, "none">];
    // DMs keep their two-note rise on the chime tone; other tones play as defined.
    const notes = id === "chime" && kind === "dm" ? ([[659, 0, 0.22], [880, 0.13, 0.22]] as Array<[number, number, number]>) : spec.notes;
    const peak = 0.2 * vol;
    for (const [freq, offset, len] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = spec.wave;
      osc.frequency.value = freq;
      const t = ctx.currentTime + 0.02 + offset;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + len + 0.02);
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
