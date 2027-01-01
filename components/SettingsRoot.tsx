"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X } from "@/components/icons";
import { useApp, type SettingsScreen } from "./AppContext";
import PermissionMatrix from "./settings/PermissionMatrix";
import { PERMISSIONS, PERM_GROUPS } from "@/lib/permissions";
import { shortTime } from "@/lib/client";
import { SOUND_TONES, type AuditEntry, AutoModConfig, Ban, Invite, Presence , Report } from "@/lib/types";
import { notificationPermission, playPing, requestNotificationPermission, type NotifyPermission } from "./notify";

type Props = {
  stack: SettingsScreen[];
  setStack: (s: SettingsScreen[]) => void;
  onClose: () => void;
};

const USER_SECTIONS: Array<[string, string]> = [
  ["account", "My Account"],
  ["appearance", "Appearance"],
  ["notifications", "Notifications"],
  ["voice", "Voice & Video"],
  ["privacy", "Privacy & Safety"],
  ["devices", "Devices"],
  ["language", "Language"],
  ["advanced", "Advanced"],
  ["developer", "Developer"],
];
const GUILD_SECTIONS: Array<[string, string]> = [
  ["overview", "Overview"],
  ["roles", "Roles"],
  ["emoji", "Emoji"],
  ["stickers", "Stickers"],
  ["invites", "Invites"],
  ["moderation", "Moderation"],
  ["screening", "Member Screening"],
  ["raid", "Raid Protection"],
  ["events", "Events"],
  ["audit-log", "Audit Log"],
  ["integrations", "Integrations"],
  ["members", "Members"],
  ["bans", "Bans"],
  ["profile", "Server Profile"],
  ["delete", "Delete Server"],
];
const CHANNEL_SECTIONS: Array<[string, string]> = [
  ["overview", "Overview"],
  ["permissions", "Permissions"],
  ["invites", "Invites"],
  ["webhooks", "Webhooks"],
  ["delete", "Delete Channel"],
];
const CATEGORY_SECTIONS: Array<[string, string]> = [
  ["overview", "Overview"],
  ["permissions", "Permissions"],
  ["delete", "Delete Category"],
];

const labelOf = (list: Array<[string, string]>, id: string) => list.find(([k]) => k === id)?.[1] ?? id;

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-3 border-b border-[var(--c-divider)] py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-primary">{label}</p>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${checked ? "bg-[var(--c-online)]" : "bg-[var(--c-divider)]"}`}
      >
        <span className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-all ${checked ? "left-5" : "left-1"}`} />
      </button>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="mb-4 block">
      <span className="block text-xs font-semibold uppercase tracking-wide text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

const inputCls = "mt-1 w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent border border-transparent focus:border-[var(--c-accent)]";
const SLOWMODE_PRESETS: Array<[number, string]> = [
  [0, "Off"],
  [5, "5 seconds"],
  [10, "10 seconds"],
  [15, "15 seconds"],
  [30, "30 seconds"],
  [60, "1 minute"],
  [120, "2 minutes"],
  [300, "5 minutes"],
  [600, "10 minutes"],
  [1800, "30 minutes"],
  [3600, "1 hour"],
  [21600, "6 hours"],
];
const btnCls = "rounded bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-40 ring-accent";
const btnAlt = "rounded bg-input px-3 py-2 text-sm text-primary ring-accent";
const btnDanger = "rounded bg-danger px-3 py-2 text-sm font-medium text-white ring-accent disabled:opacity-40";

function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mb-5 rounded-lg border border-[var(--c-divider)] bg-[var(--c-side)] p-4">
      {title && <h3 className="mb-3 text-sm font-semibold text-header">{title}</h3>}
      {children}
    </section>
  );
}

function PageTitle({ title, desc }: { title: string; desc?: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-xl font-semibold text-header">{title}</h2>
      {desc && <p className="mt-1 text-sm text-muted">{desc}</p>}
    </div>
  );
}

export default function SettingsRoot({ stack, setStack, onClose }: Props) {
  const { boot, openSettings } = useApp();
  const current = stack[stack.length - 1];
  const root = stack[0];
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  const push = (s: SettingsScreen) => setStack([...stack, s]);
  const replace = (s: SettingsScreen) => setStack([...stack.slice(0, -1), s]);
  const back = () => (stack.length > 1 ? setStack(stack.slice(0, -1)) : onClose());

  const guildName = (id: string) => boot.guilds.find((g) => g.id === id)?.name ?? "Server";
  const channelName = (id: string) => boot.channels.find((c) => c.id === id)?.name ?? "channel";
  const roleName = (id: string) => boot.roles.find((r) => r.id === id)?.name ?? "role";
  const catName = (id: string) => boot.categories.find((c) => c.id === id)?.name ?? "category";

  const nav =
    root.kind === "user"
      ? USER_SECTIONS
      : root.kind === "guild"
        ? GUILD_SECTIONS
        : root.kind === "channel"
          ? CHANNEL_SECTIONS
          : CATEGORY_SECTIONS;
  const navTitle =
    root.kind === "user"
      ? "User Settings"
      : root.kind === "guild"
        ? `${guildName(root.guildId)} — Server Settings`
        : root.kind === "channel"
          ? `#${channelName(root.channelId)} — Channel Settings`
          : root.kind === "category"
            ? `${catName(root.categoryId)} — Category Settings`
            : "Settings";

  const navClick = (id: string) => {
    const next = { ...root, section: id } as SettingsScreen;
    if (isMobile) setStack([root, next]);
    else setStack([next]);
  };

  // Breadcrumbs: one entry per level; a section label appears only where that level ends
  // (so mobile "section list -> section" reads Settings > Server > Raid Protection, not Settings > Server > Overview > Server > ...).
  const crumbs: Array<{ label: string; index: number }> = [{ label: "Settings", index: 0 }];
  const leafLabel = (f: SettingsScreen) => {
    if (f.kind === "user") return labelOf(USER_SECTIONS, f.section);
    if (f.kind === "guild") return labelOf(GUILD_SECTIONS, f.section);
    if (f.kind === "channel") return labelOf(CHANNEL_SECTIONS, f.section);
    if (f.kind === "category") return labelOf(CATEGORY_SECTIONS, f.section);
    return "";
  };
  stack.forEach((s, i) => {
    const prev = i > 0 ? stack[i - 1] : null;
    const next = i < stack.length - 1 ? stack[i + 1] : null;
    if (s.kind === "user") {
      if (i === 0) crumbs.push({ label: "User Settings", index: i });
    } else if (s.kind === "guild") {
      if (i === 0 || prev?.kind !== "guild") crumbs.push({ label: guildName(s.guildId), index: i });
    } else if (s.kind === "role") {
      if (prev?.kind !== "role") crumbs.push({ label: "Roles", index: i });
      crumbs.push({ label: `@${roleName(s.roleId)}`, index: i });
      if (s.sub) crumbs.push({ label: s.sub === "display" ? "Colour & Display" : s.sub === "permissions" ? "Permissions" : "Members", index: i });
      return;
    } else if (s.kind === "channel") {
      if (i === 0 || prev?.kind !== "channel") crumbs.push({ label: `#${channelName(s.channelId)}`, index: i });
    } else if (s.kind === "category") {
      if (i === 0 || prev?.kind !== "category") crumbs.push({ label: catName(s.categoryId), index: i });
    }
    if (i === stack.length - 1 || next?.kind !== s.kind) crumbs.push({ label: leafLabel(s), index: i });
  });

  const deduped: Array<{ label: string; index: number }> = [];
  for (const c of crumbs) {
    if (deduped.length && deduped[deduped.length - 1].label === c.label) deduped[deduped.length - 1] = c;
    else deduped.push(c);
  }
  crumbs.splice(0, crumbs.length, ...deduped);
  const showNav = !isMobile || stack.length === 1;
  const showContent = !isMobile || stack.length > 1;

  return (
    <div className="fixed inset-0 z-[60] flex surface-chat text-primary" role="dialog" aria-modal="true" aria-label="Settings" data-testid="settings-overlay">
      {showNav && (
        <aside className="flex w-full flex-col surface-side pt-safe scroll-thin md:w-64 md:shrink-0 md:overflow-y-auto md:border-r md:border-[var(--c-divider)]">
          <div className="flex items-center justify-between px-4 pb-2 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{navTitle}</p>
            <button type="button" onClick={onClose} aria-label="Close settings" className="rounded p-1 text-muted hover:text-primary md:hidden">
              <X size={20} />
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto px-2 pb-6 scroll-thin">
            {nav.map(([id, label]) => {
              const active = current.kind === root.kind && "section" in current && current.section === id;
              const danger = id === "delete";
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navClick(id)}
                  aria-current={active ? "page" : undefined}
                  className={`flex w-full items-center justify-between rounded px-3 py-2 text-left text-sm ring-accent ${
                    active ? "bg-selected text-header" : danger ? "text-danger hover:bg-hover" : "text-muted hover:bg-hover hover:text-primary"
                  }`}
                >
                  <span>{label}</span>
                  {isMobile && <ChevronRight size={14} />}
                </button>
              );
            })}
          </nav>
        </aside>
      )}

      {showContent && (
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b border-[var(--c-divider)] px-3 py-2 pt-safe md:px-6">
            <button type="button" onClick={back} aria-label="Back" className="rounded p-1.5 text-muted hover:text-primary hover:bg-hover ring-accent">
              <ChevronLeft size={20} />
            </button>
            <nav className="flex min-w-0 flex-1 flex-nowrap items-center gap-1 overflow-x-auto whitespace-nowrap text-sm scroll-thin" aria-label="Breadcrumb" data-testid="settings-breadcrumbs">
              {crumbs.map((c, i) => (
                <span key={`${c.label}-${i}`} className="flex shrink-0 items-center gap-1">
                  {i > 0 && <ChevronRight size={12} className="text-muted" />}
                  <button
                    type="button"
                    onClick={() => setStack(stack.slice(0, c.index + 1))}
                    className={`max-w-[180px] truncate rounded px-1 py-0.5 hover:underline ring-accent ${i === crumbs.length - 1 ? "font-semibold text-header" : "text-muted"}`}
                  >
                    {c.label}
                  </button>
                </span>
              ))}
            </nav>
            <button type="button" onClick={onClose} aria-label="Close settings" className="rounded p-1.5 text-muted hover:text-primary hover:bg-hover">
              <X size={20} />
            </button>
          </div>
          <div className="settings-screen flex-1 overflow-y-auto p-4 pb-16 scroll-thin md:p-8" key={JSON.stringify(current)}>
            <div className="mx-auto max-w-3xl">
              {renderScreen(current, push, replace, onClose, openSettings)}
            </div>
          </div>
        </main>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Screen router                                                       */
/* ------------------------------------------------------------------ */

function renderScreen(
  screen: SettingsScreen,
  push: (s: SettingsScreen) => void,
  replace: (s: SettingsScreen) => void,
  onClose: () => void,
  openSettings: (s: SettingsScreen) => void,
) {
  if (screen.kind === "user") return <UserScreen section={screen.section} />;
  if (screen.kind === "guild") return <GuildScreen screen={screen} push={push} onClose={onClose} />;
  if (screen.kind === "role") return <RoleScreen screen={screen} push={push} replace={replace} />;
  if (screen.kind === "channel") return <ChannelScreen screen={screen} onClose={onClose} openSettings={openSettings} />;
  return <CategoryScreen screen={screen} onClose={onClose} openSettings={openSettings} />;
}

/* ------------------------------------------------------------------ */
/* User settings                                                       */
/* ------------------------------------------------------------------ */

const LANGS: Array<[string, string]> = [
  ["en-US", "English (US)"],
  ["en-GB", "English (UK)"],
  ["es-ES", "Español"],
  ["fr", "Français"],
  ["de", "Deutsch"],
  ["ja", "日本語"],
];

function UserScreen({ section }: { section: string }) {
  const { boot, saveSettings, toast, refresh } = useApp();
  const s = boot.settings;
  const me = boot.members.find((m) => m.id === boot.me);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });

  if (section === "account") {
    return (
      <div data-testid="settings-user-account">
        <PageTitle title="My Account" desc="Profile, password, two-factor login and current status." />
        <Card title="Profile">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-16 w-16 items-center justify-center rounded-full text-xl font-bold" style={{ background: me?.color, color: "#fff" }}>
              {me?.name.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <p className="text-lg font-semibold text-header">{me?.name}</p>
              <p className="text-sm text-muted">{s.email}</p>
            </div>
            <button type="button" className={`${btnAlt} ml-auto`} onClick={() => toast("Avatar upload is not built yet")}>
              Change Avatar
            </button>
          </div>
          <Field label="Login email">
            <input value={s.email} readOnly className={inputCls} />
          </Field>
          <Field label="Status">
            <select
              value={s.status}
              onChange={async (e) => {
                await saveSettings({ status: e.target.value as Presence });
                toast("Status updated");
              }}
              className={inputCls}
            >
              <option value="online">Online</option>
              <option value="idle">Idle</option>
              <option value="dnd">Do Not Disturb</option>
              <option value="offline">Invisible</option>
            </select>
          </Field>
          <Field label="Custom status">
            <div className="flex gap-2">
              <input
                defaultValue={s.customStatus}
                placeholder="What are you doing?"
                onBlur={async (e) => {
                  await saveSettings({ customStatus: e.target.value });
                  await fetch("/api/presence", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ presence: s.status, customStatus: e.target.value }),
                  });
                  await refresh();
                }}
                className={inputCls}
              />
            </div>
          </Field>
        </Card>
        <Card title="Password">
          <Field label="Current password">
            <input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} className={inputCls} />
          </Field>
          <Field label="New password">
            <input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Confirm new password">
            <input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} className={inputCls} />
          </Field>
          <button
            type="button"
            className={btnCls}
            data-testid="update-password"
            onClick={async () => {
              if (!pw.current || pw.next.length < 8 || pw.next !== pw.confirm) {
                toast("Enter your current password and a matching new password (8+ characters).");
                return;
              }
              const res = await fetch("/api/auth/password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ currentPassword: pw.current, newPassword: pw.next }),
              });
              const data = (await res.json().catch(() => ({}))) as { error?: string };
              if (res.ok) {
                setPw({ current: "", next: "", confirm: "" });
                toast("Password updated");
              } else {
                toast(data.error ?? "Could not update the password");
              }
            }}
          >
            Update Password
          </button>
        </Card>
        <TwoFactorCard />
        <AccountAuthCard />
      </div>
    );
  }

  if (section === "appearance") {
    const themes: Array<[string, string, string]> = [
      ["dark", "Discord Dark", "#313338"],
      ["midnight", "Midnight", "#1e2027"],
      ["nebula", "Nebula", "#241b44"],
      ["day", "Day", "#ffffff"],
    ];
    return (
      <div>
        <PageTitle title="Appearance" desc="Theme, text size, accessibility and message spacing." />
        <Card title="Theme">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {themes.map(([id, label, bg]) => (
              <button
                key={id}
                type="button"
                onClick={async () => {
                  document.documentElement.dataset.theme = id;
                  localStorage.setItem("nexus-theme", id);
                  await saveSettings({ theme: id as typeof s.theme });
                }}
                aria-pressed={s.theme === id}
                className={`rounded-lg border-2 p-2 text-left ring-accent ${s.theme === id ? "border-[var(--c-accent)]" : "border-transparent"}`}
              >
                <span className="block h-14 w-full rounded" style={{ background: bg }} />
                <span className="mt-1 block text-xs font-medium text-primary">{label}</span>
              </button>
            ))}
          </div>
        </Card>
        <Card title="Text and spacing">
          <div data-testid="accessibility-settings">
            <Field label={`Text size (${s.fontScale}%)`}>
              <input
                type="range"
                min={80}
                max={150}
                step={5}
                value={s.fontScale}
                aria-label="Text size percent"
                data-testid="font-scale-slider"
                onChange={(e) => void saveSettings({ fontScale: Number(e.target.value) })}
                className="mt-2 w-full"
              />
            </Field>
            <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Text size presets">
              {([["Default", 100], ["Large", 120], ["Extra large", 140]] as Array<[string, number]>).map(([label, size]) => (
                <button
                  key={size}
                  type="button"
                  data-testid={`font-preset-${size}`}
                  onClick={() => void saveSettings({ fontScale: size })}
                  aria-pressed={s.fontScale === size}
                  className={`${s.fontScale === size ? btnCls : btnAlt}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mb-1 text-sm font-medium text-primary">Message spacing</p>
            <div className="flex gap-2">
              {(["cozy", "compact"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  data-testid={`message-display-${m}`}
                  onClick={() => void saveSettings({ messageDisplay: m })}
                  aria-pressed={s.messageDisplay === m}
                  className={`${s.messageDisplay === m ? btnCls : btnAlt} capitalize`}
                >
                  {m === "compact" ? "Compact" : "Cozy"}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted">Compact puts messages closer together and hides avatars on follow-up lines.</p>
          </div>
        </Card>
        <Card title="Accessibility">
          <Toggle
            label="Reduced motion"
            hint="Turn off animations, transitions and smooth scrolling."
            checked={s.reduceMotion === true}
            onChange={(v) => void saveSettings({ reduceMotion: v })}
          />
          <Toggle
            label="High contrast"
            hint="Brighter text, stronger dividers and clear focus outlines."
            checked={s.highContrast === true}
            onChange={(v) => void saveSettings({ highContrast: v })}
          />
          <p className="mt-2 text-xs text-muted">These settings are saved to your account and follow you to every device.</p>
        </Card>
      </div>
    );
  }

  if (section === "notifications") {
    const n = s.notifications;
    return (
      <div>
        <PageTitle title="Notifications" desc="Choose what pings you and how." />
        <Card title="Message notifications">
          <Toggle label="Desktop notifications" checked={n.desktop} onChange={(v) => void saveSettings({ notifications: { ...n, desktop: v } })} />
          <Toggle label="Only @mentions" hint="Mute everything except direct mentions and replies." checked={n.mentionsOnly} onChange={(v) => void saveSettings({ notifications: { ...n, mentionsOnly: v } })} />
          <Toggle label="Message sounds" checked={n.messageSounds} onChange={(v) => void saveSettings({ notifications: { ...n, messageSounds: v } })} />
          <Toggle label="Direct message sounds" checked={n.dmSounds} onChange={(v) => void saveSettings({ notifications: { ...n, dmSounds: v } })} />
          <Toggle label="Unread badge" checked={n.unreadBadge} onChange={(v) => void saveSettings({ notifications: { ...n, unreadBadge: v } })} />
        </Card>
        <Card title="Notification sound">
          <div data-testid="sound-settings">
            <p className="mb-2 text-sm text-muted">Pick a built-in tone and set its volume. The tones are made in the browser; no sound files are stored.</p>
            <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Notification tone">
              {SOUND_TONES.map((t) => {
                const active = (n.sound ?? "chime") === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`sound-tone-${t.id}`}
                    onClick={() => {
                      void saveSettings({ notifications: { ...n, sound: t.id } });
                      playPing("mention", t.id, n.soundVolume ?? 70);
                    }}
                    className={`rounded-md px-3 py-1.5 text-sm ring-accent ${active ? "bg-accent text-white" : "bg-input text-primary hover:bg-hover"}`}
                  >
                    {t.label}
                  </button>
                );
              })}
              <button
                type="button"
                data-testid="sound-test"
                onClick={() => playPing("mention", n.sound ?? "chime", n.soundVolume ?? 70)}
                className={btnAlt}
              >
                Play test
              </button>
            </div>
            <Field label={`Volume (${n.soundVolume ?? 70}%)`}>
              <input
                type="range"
                min={0}
                max={100}
                value={n.soundVolume ?? 70}
                aria-label="Notification sound volume"
                data-testid="sound-volume"
                onChange={(e) => void saveSettings({ notifications: { ...n, soundVolume: Number(e.target.value) } })}
                onMouseUp={(e) => playPing("mention", n.sound ?? "chime", Number((e.target as HTMLInputElement).value))}
                onTouchEnd={(e) => playPing("mention", n.sound ?? "chime", Number((e.target as HTMLInputElement).value))}
                className="mt-2 w-full"
              />
            </Field>
            <p className="text-xs text-muted">The sound plays when a mention, reply or DM arrives while Nexus is open.</p>
          </div>
        </Card>
        <BrowserNotificationCard />
        <PushCard />
        <InstallCard />
      </div>
    );
  }

  if (section === "voice") {
    const v = s.voice;
    return (
      <div>
        <PageTitle title="Voice & Video" desc="Devices and audio levels used when voice is added." />
        <Card>
          <Field label="Input device">
            <select value={v.inputDevice} onChange={(e) => void saveSettings({ voice: { ...v, inputDevice: e.target.value } })} className={inputCls}>
              <option>Default microphone</option>
              <option>USB headset microphone</option>
              <option>Yeti Nano</option>
            </select>
          </Field>
          <Field label="Output device">
            <select value={v.outputDevice} onChange={(e) => void saveSettings({ voice: { ...v, outputDevice: e.target.value } })} className={inputCls}>
              <option>Default speakers</option>
              <option>USB headset</option>
              <option>HDMI monitor</option>
            </select>
          </Field>
          <Field label={`Input volume (${v.inputVolume}%)`}>
            <input type="range" min={0} max={100} value={v.inputVolume} onChange={(e) => void saveSettings({ voice: { ...v, inputVolume: Number(e.target.value) } })} className="mt-2 w-full" />
          </Field>
          <Field label={`Output volume (${v.outputVolume}%)`}>
            <input type="range" min={0} max={100} value={v.outputVolume} onChange={(e) => void saveSettings({ voice: { ...v, outputVolume: Number(e.target.value) } })} className="mt-2 w-full" />
          </Field>
          <Toggle label="Noise suppression" checked={v.noiseSuppress} onChange={(x) => void saveSettings({ voice: { ...v, noiseSuppress: x } })} />
          <Toggle label="Echo cancellation" checked={v.echoCancel} onChange={(x) => void saveSettings({ voice: { ...v, echoCancel: x } })} />
          <Field label="Input mode">
            <select value={v.inputMode} onChange={(e) => void saveSettings({ voice: { ...v, inputMode: e.target.value as "voice" | "push" } })} className={inputCls}>
              <option value="voice">Voice activity</option>
              <option value="push">Push to talk</option>
            </select>
          </Field>
        </Card>
      </div>
    );
  }

  if (section === "privacy") {
    const p = s.privacy;
    return (
      <div>
        <PageTitle title="Privacy & Safety" desc="Who can reach you and what other people see." />
        <Card>
          <Field label="Direct messages from server members">
            <select value={p.dmFromMembers} onChange={(e) => void saveSettings({ privacy: { ...p, dmFromMembers: e.target.value as typeof p.dmFromMembers } })} className={inputCls}>
              <option value="all">Everyone</option>
              <option value="friends">Friends only</option>
              <option value="none">Nobody</option>
            </select>
          </Field>
          <Toggle label="Read receipts" hint="Show others when you read their messages." checked={p.readReceipts} onChange={(v) => void saveSettings({ privacy: { ...p, readReceipts: v } })} />
          <Toggle label="Typing indicator" hint="Show others when you are typing." checked={p.typingIndicator} onChange={(v) => void saveSettings({ privacy: { ...p, typingIndicator: v } })} />
          <Toggle label="Friend requests" hint="Allow other members to send you friend requests." checked={p.friendRequests} onChange={(v) => void saveSettings({ privacy: { ...p, friendRequests: v } })} />
        </Card>
      </div>
    );
  }

  if (section === "devices") {
    return (
      <div>
        <PageTitle title="Devices" desc="Where your account is signed in." />
        <Card>
          {s.devices.map((d) => (
            <div key={d.id} className="flex items-center gap-3 border-b border-[var(--c-divider)] py-3 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-primary">
                  {d.name} {d.current && <span className="ml-1 rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold">THIS DEVICE</span>}
                </p>
                <p className="text-xs text-muted">Last active {shortTime(d.lastActive)}</p>
              </div>
              {!d.current && <button type="button" className={btnAlt} onClick={() => toast("Device sign-out is not enforced yet")}>Sign Out</button>}
            </div>
          ))}
        </Card>
      </div>
    );
  }

  if (section === "language") {
    return (
      <div>
        <PageTitle title="Language" desc="The language Nexus uses for labels and dates." />
        <Card>
          <Field label="Language">
            <select value={s.language} onChange={(e) => void saveSettings({ language: e.target.value })} className={inputCls}>
              {LANGS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <p className="text-xs text-muted">Saved for the next pass; most text is still English only.</p>
        </Card>
      </div>
    );
  }

  if (section === "advanced") {
    return (
      <div>
        <PageTitle title="Advanced" desc="Extra options for how messages show." />
        <Card>
          <Toggle label="Auto gain control" hint="Normalise loud audio in voice." checked={s.advancedAutoGain} onChange={(v) => void saveSettings({ advancedAutoGain: v })} />
          <Toggle label="Show spoilers on click" hint="Spoiler text stays hidden until clicked." checked={s.showSpoilers} onChange={(v) => void saveSettings({ showSpoilers: v })} />
        </Card>
      </div>
    );
  }

  if (section === "developer") {
    return (
      <div>
        <PageTitle title="Developer" desc="Tools for building bots and debugging the API." />
        <Card>
          <Toggle label="Developer Mode" hint="Show message and channel IDs in copy actions." checked={s.developerMode} onChange={(v) => void saveSettings({ developerMode: v })} />
          <button
            type="button"
            className={`${btnAlt} mt-3`}
            onClick={() => {
              void navigator.clipboard?.writeText(JSON.stringify(boot, null, 2)).catch(() => {});
              toast("Bootstrap JSON copied to clipboard");
            }}
          >
            Copy App State JSON
          </button>
        </Card>
        <Card title="API endpoints">
          <ul className="space-y-1 text-xs text-muted">
            <li><code className="text-accent">GET /api/bootstrap</code> — all data for the signed-in user</li>
            <li><code className="text-accent">POST /api/messages</code> — send a message (bot bearer token works too)</li>
            <li><code className="text-accent">GET /api/bot/me</code> — bot handshake, needs <code>Authorization: Bearer &lt;token&gt;</code></li>
            <li><code className="text-accent">GET /api/search?q=&amp;from=&amp;in=&amp;has=</code> — filtered search</li>
            <li><code className="text-accent">PUT /api/channels/&lt;id&gt;/permissions</code> — allow / deny / inherit overwrites</li>
            <li><code className="text-accent">POST /api/webhooks/&lt;id&gt;/&lt;token&gt;</code> — run a webhook</li>
            <li>Bot setup is in <code>docs/bot-workflow.md</code>.</li>
          </ul>
        </Card>
      </div>
    );
  }

  return <PageTitle title="My Account" />;
}

/* ------------------------------------------------------------------ */
/* Guild settings                                                      */
/* ------------------------------------------------------------------ */

function GuildScreen({ screen, push, onClose }: { screen: Extract<SettingsScreen, { kind: "guild" }>; push: (s: SettingsScreen) => void; onClose: () => void }) {
  const ctx = useApp();
  const { boot, refresh, toast, selectGuild, selectChannel } = ctx;
  const guildId = screen.guildId;
  const guild = boot.guilds.find((g) => g.id === guildId);
  const canManage = (boot.guildPermissions[guildId] ?? []).includes("MANAGE_GUILD");
  const canChannels = (boot.guildPermissions[guildId] ?? []).includes("MANAGE_CHANNELS");
  const canRoles = (boot.guildPermissions[guildId] ?? []).includes("MANAGE_ROLES");
  const canEmoji = (boot.guildPermissions[guildId] ?? []).includes("MANAGE_EMOJIS");
  const canWebhooks = (boot.guildPermissions[guildId] ?? []).includes("MANAGE_WEBHOOKS");
  const canBan = (boot.guildPermissions[guildId] ?? []).includes("BAN_MEMBERS");
  const roles = boot.roles.filter((r) => r.guildId === guildId);
  const channels = boot.channels.filter((c) => c.guildId === guildId);
  const [audit, setAudit] = useState<AuditEntry[] | null>(null);
  const [auditActions, setAuditActions] = useState<string[]>([]);
  const [auditFilters, setAuditFilters] = useState<{ action: string; actor: string; from: string; to: string }>({
    action: "",
    actor: "",
    from: "",
    to: "",
  });
  const [bans, setBans] = useState<Ban[] | null>(null);
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});

  useEffect(() => {
    setAudit(null);
    setBans(null);
    setInvites(null);
  if (screen.section === "audit-log") {
      fetch(`/api/guilds/${guildId}/audit-log`)
        .then((r) => r.json())
        .then((d: { entries?: AuditEntry[]; error?: string }) => {
          if (d.entries) setAudit(d.entries);
          else {
            toast(d.error ?? "Cannot read audit log");
            setAudit([]);
          }
        })
        .catch(() => setAudit([]));
    }
    if (screen.section === "bans") {
      fetch(`/api/guilds/${guildId}/bans`)
        .then((r) => r.json())
        .then((d: { bans?: Ban[]; error?: string }) => {
          if (d.bans) setBans(d.bans);
          else {
            toast(d.error ?? "Cannot read bans");
            setBans([]);
          }
        })
        .catch(() => setBans([]));
    }
    if (screen.section === "invites") {
      fetch(`/api/guilds/${guildId}/invites`)
        .then((r) => r.json())
        .then((d: { invites?: Invite[] }) => setInvites(d.invites ?? []))
        .catch(() => setInvites([]));
    }
  }, [guildId, screen.section, toast]);

  // Audit log reload when a filter changes (action, user, date range)
  useEffect(() => {
    if (screen.section !== "audit-log") return;
    const qs = new URLSearchParams();
    if (auditFilters.action) qs.set("action", auditFilters.action);
    if (auditFilters.actor) qs.set("actor", auditFilters.actor);
    if (auditFilters.from) qs.set("from", auditFilters.from);
    if (auditFilters.to) qs.set("to", auditFilters.to);
    fetch(`/api/guilds/${guildId}/audit-log?${qs.toString()}`)
      .then((r) => r.json())
      .then((d: { entries?: AuditEntry[]; actions?: string[] }) => {
        if (d.entries) {
          setAudit(d.entries);
          setAuditActions(d.actions ?? []);
        } else {
          setAudit([]);
        }
      })
      .catch(() => setAudit([]));
  }, [guildId, screen.section, auditFilters]);

  if (!guild) return <PageTitle title="Server not found" />;

  if (screen.section === "overview") {
    return (
      <div>
        <PageTitle title="Server Overview" desc={guild.name} />
        <Card title="Server identity">
          <Field label="Server name" hint={canManage ? undefined : "You need Manage Server to edit this."}>
            <input value={form.name ?? guild.name} disabled={!canManage} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Icon (1-2 letters)">
            <input value={form.icon ?? guild.icon ?? ""} disabled={!canManage} maxLength={2} onChange={(e) => setForm({ ...form, icon: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Description">
            <textarea value={form.description ?? guild.description} disabled={!canManage} rows={2} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Icon colour">
            <input type="color" value={form.color ?? guild.color} disabled={!canManage} onChange={(e) => setForm({ ...form, color: e.target.value })} className="mt-1 h-9 w-24 rounded bg-input" />
          </Field>
          {canManage && (
            <button
              type="button"
              className={btnCls}
              onClick={async () => {
                const res = await fetch(`/api/guilds/${guildId}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    name: form.name ?? guild.name,
                    icon: form.icon ?? guild.icon ?? "",
                    description: form.description ?? guild.description,
                    color: form.color ?? guild.color,
                  }),
                });
                const data = (await res.json().catch(() => ({}))) as { error?: string };
                if (res.ok) {
                  toast("Server updated");
                  setForm({});
                  await refresh();
                } else toast(data.error ?? "Could not save");
              }}
            >
              Save Changes
            </button>
          )}
        </Card>
        <div className="grid grid-cols-3 gap-3">
          {[
            ["Members", boot.roles.filter((r) => r.guildId === guildId).flatMap((r) => r.memberIds).filter((v, i, a) => a.indexOf(v) === i).length],
            ["Channels", channels.length],
            ["Roles", roles.length],
          ].map(([label, value]) => (
            <Card key={label}>
              <p className="text-2xl font-bold text-header">{value}</p>
              <p className="text-xs text-muted">{label}</p>
            </Card>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" className={btnAlt} onClick={() => push({ kind: "guild", guildId, section: "roles" })}>
            Roles & Permissions
          </button>
          <button type="button" className={btnAlt} onClick={() => push({ kind: "guild", guildId, section: "members" })}>
            Members
          </button>
          <button type="button" className={btnAlt} onClick={() => push({ kind: "guild", guildId, section: "invites" })}>
            Invites
          </button>
          <button type="button" className={btnAlt} onClick={() => push({ kind: "guild", guildId, section: "audit-log" })}>
            Audit Log
          </button>
        </div>
        <Card title="Server data and phone link">
          <div className="grid gap-3 md:grid-cols-2">
            <div data-testid="backup-card" className="rounded-lg border border-[var(--c-divider)] p-3">
              <p className="mb-1 text-sm font-semibold text-header">Backup and restore</p>
              <p className="mb-2 text-xs text-muted">
                Run these on the PC that hosts Nexus. The backup is one zip of the database, push keys and uploads in
                <code className="mx-1 rounded bg-input px-1">backups/</code>.
              </p>
              <pre className="mb-2 overflow-x-auto rounded bg-input p-2 text-[11px] text-primary scroll-thin">
{"npm run backup"}
                <br />
                {"npm run restore"}
              </pre>
              <p className="text-[11px] text-muted">Restore saves the current data to backups/pre-restore-*.zip first. Steps: docs/backup.md</p>
            </div>
            <div data-testid="tunnel-card" className="rounded-lg border border-[var(--c-divider)] p-3">
              <p className="mb-1 text-sm font-semibold text-header">Open Nexus on your phone (free https link)</p>
              <p className="mb-2 text-xs text-muted">
                A temporary https address for install, push and calls on your phone. No account, no paid hosting.
              </p>
              <pre className="mb-2 overflow-x-auto rounded bg-input p-2 text-[11px] text-primary scroll-thin">npm run tunnel</pre>
              <p className="text-[11px] text-muted">Keep the window open while you use the phone. The address changes each run. Steps: docs/tunnel.md</p>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  if (screen.section === "roles") {
    return (
      <div>
        <PageTitle title="Roles" desc="Pick a role to edit its permissions, colour and members." />
        <Card>
          {roles
            .sort((a, b) => b.position - a.position)
            .map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => push({ kind: "role", guildId, roleId: r.id })}
                className="flex w-full items-center gap-3 rounded px-2 py-2.5 text-left hover-row ring-accent"
              >
                <span className="h-3 w-3 rounded-full" style={{ background: r.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-primary">
                    {r.name} {r.id === guildId && <span className="text-xs font-normal text-muted">(default)</span>}
                  </span>
                  <span className="block text-xs text-muted">
                    {r.permissions.includes("ADMINISTRATOR") ? "Administrator" : `${r.permissions.length} permissions`} · {r.memberIds.length} members
                  </span>
                </span>
                <ChevronRight size={16} className="text-muted" />
              </button>
            ))}
        </Card>
        {canRoles ? (
          <Card title="Create a role">
            <div className="flex gap-2">
              <input placeholder="Role name" value={form.newRole ?? ""} onChange={(e) => setForm({ ...form, newRole: e.target.value })} className={inputCls} />
              <button
                type="button"
                className={btnCls}
                disabled={!form.newRole?.trim()}
                onClick={async () => {
                  const res = await fetch(`/api/guilds/${guildId}/roles`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ name: form.newRole.trim(), color: "#99aab5", permissions: ["SEND_MESSAGES"] }),
                  });
                  const data = (await res.json().catch(() => ({}))) as { role?: { id: string }; error?: string };
                  if (res.ok && data.role) {
                    setForm({});
                    await refresh();
                    push({ kind: "role", guildId, roleId: data.role.id });
                  } else toast(data.error ?? "Could not create role");
                }}
              >
                Create Role
              </button>
            </div>
          </Card>
        ) : (
          <p className="text-sm text-muted">You need Manage Roles to add or edit roles.</p>
        )}
      </div>
    );
  }

  if (screen.section === "emoji" || screen.section === "stickers") {
    const isEmoji = screen.section === "emoji";
    return (
      <div data-testid={isEmoji ? "emoji-settings" : "sticker-settings"}>
        <PageTitle title={isEmoji ? "Emoji" : "Stickers"} desc={isEmoji ? "Custom emoji for this server. Use them as :name: in messages." : "Big emoji stickers for this server."} />
        <Card title={isEmoji ? "Server emoji" : "Server stickers"}>
          {(isEmoji ? boot.emojis.filter((e) => e.guildId === guildId) : boot.stickers.filter((e) => e.guildId === guildId)).length === 0 && (
            <p className="text-sm text-muted">Nothing added yet.</p>
          )}
          {isEmoji
            ? boot.emojis
                .filter((e) => e.guildId === guildId)
                .map((e) => (
                  <div key={e.id} className="flex items-center gap-3 border-b border-[var(--c-divider)] py-2 last:border-b-0">
                    {e.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={e.url} alt={`:${e.name}:`} className="h-8 w-8 object-contain" data-testid={`emoji-img-${e.name}`} />
                    ) : (
                      <span className="text-2xl">{e.emoji}</span>
                    )}
                    <span className="flex-1 text-sm text-primary">:{e.name}:</span>
                    {canEmoji && (
                      <button
                        type="button"
                        className="text-xs text-danger"
                        onClick={async () => {
                          await fetch(`/api/guilds/${guildId}/emojis`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: e.id, kind: "emoji" }) });
                          await refresh();
                        }}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                ))
            : boot.stickers
                .filter((e) => e.guildId === guildId)
                .map((st) => (
                  <div key={st.id} className="flex items-center gap-3 border-b border-[var(--c-divider)] py-2 last:border-b-0">
                    <span className="text-2xl">{st.emoji}</span>
                    <span className="flex-1">
                      <span className="block text-sm text-primary">{st.name}</span>
                      <span className="block text-xs text-muted">{st.description}</span>
                    </span>
                    {canEmoji && (
                      <button
                        type="button"
                        className="text-xs text-danger"
                        onClick={async () => {
                          await fetch(`/api/guilds/${guildId}/emojis`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: st.id, kind: "sticker" }) });
                          await refresh();
                        }}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                ))}
        </Card>
        {canEmoji && (
          <Card title={isEmoji ? "Add emoji" : "Add sticker"}>
            <div className="flex flex-wrap gap-2">
              <input placeholder="Name (e.g. hype)" value={form.emojiName ?? ""} onChange={(e) => setForm({ ...form, emojiName: e.target.value })} className={`${inputCls} flex-1`} />
              <input placeholder="Emoji character" value={form.emojiChar ?? ""} onChange={(e) => setForm({ ...form, emojiChar: e.target.value })} className={`${inputCls} w-28`} aria-label="Emoji character" />
              {!isEmoji && <input placeholder="Description" value={form.emojiDesc ?? ""} onChange={(e) => setForm({ ...form, emojiDesc: e.target.value })} className={`${inputCls} flex-1`} />}
              <button
                type="button"
                className={btnCls}
                data-testid="emoji-add"
                onClick={async () => {
                  const res = await fetch(`/api/guilds/${guildId}/emojis`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ kind: isEmoji ? "emoji" : "sticker", name: form.emojiName, emoji: form.emojiChar, url: isEmoji ? form.emojiUrl : undefined, description: form.emojiDesc }),
                  });
                  const data = (await res.json().catch(() => ({}))) as { error?: string };
                  if (res.ok) {
                    setForm({});
                    toast(isEmoji ? "Emoji added" : "Sticker added");
                    await refresh();
                  } else toast(data.error ?? "Could not add");
                }}
              >
                Add
              </button>
            </div>
            {isEmoji && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--c-divider)] pt-3">
                <label className={`${btnAlt} cursor-pointer`}>
                  {form.emojiUrl ? "Change image" : "Upload image (PNG, JPG, GIF, WEBP, max 512 KB)"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp"
                    className="hidden"
                    data-testid="emoji-upload"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      if (file.size > 512 * 1024) {
                        toast("Emoji images must be 512 KB or smaller");
                        return;
                      }
                      const fd = new FormData();
                      fd.append("file", file, file.name);
                      const up = await fetch("/api/files", { method: "POST", body: fd });
                      const upData = (await up.json().catch(() => ({}))) as { file?: { url?: string }; error?: string };
                      if (!up.ok || !upData.file?.url) {
                        toast(upData.error ?? "Upload failed");
                        return;
                      }
                      const fileUrl = upData.file.url;
                      setForm((f) => ({
                        ...f,
                        emojiUrl: fileUrl,
                        emojiName: f.emojiName || file.name.replace(/\.[a-z0-9]+$/i, "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 32),
                      }));
                      toast("Image uploaded. Check the name, then press Add.");
                    }}
                  />
                </label>
                {form.emojiUrl && (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={form.emojiUrl} alt="Emoji preview" className="h-8 w-8 object-contain" data-testid="emoji-upload-preview" />
                    <button type="button" className="text-xs text-muted hover:text-primary" onClick={() => setForm((f) => ({ ...f, emojiUrl: "" }))}>
                      Remove image
                    </button>
                  </>
                )}
                <p className="w-full text-xs text-muted">An emoji can be a character or an uploaded image, not both. Use it as :name: in messages and the emoji picker.</p>
              </div>
            )}
          </Card>
        )}
      </div>
    );
  }

  if (screen.section === "invites") {
    return (
      <div>
        <PageTitle title="Invites" desc="Codes people can use to join this server." />
        {canManage && (
          <Card title="Create invite">
            <div className="grid gap-2 sm:grid-cols-4">
              <select value={form.invCh ?? channels.find((c) => c.type === "text")?.id ?? ""} onChange={(e) => setForm({ ...form, invCh: e.target.value })} className={inputCls} aria-label="Invite channel">
                {channels
                  .filter((c) => c.type === "text" || c.type === "announcement")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.name}
                    </option>
                  ))}
              </select>
              <input type="number" min={0} placeholder="Max uses (0=∞)" value={form.invMax ?? "0"} onChange={(e) => setForm({ ...form, invMax: e.target.value })} className={inputCls} aria-label="Max uses" />
              <input type="number" min={0} placeholder="Hours (0=never)" value={form.invHours ?? "24"} onChange={(e) => setForm({ ...form, invHours: e.target.value })} className={inputCls} aria-label="Expires in hours" />
              <button
                type="button"
                className={btnCls}
                onClick={async () => {
                  const res = await fetch(`/api/guilds/${guildId}/invites`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      channelId: form.invCh ?? channels.find((c) => c.type === "text")?.id,
                      maxUses: Number(form.invMax ?? 0),
                      expiresInHours: Number(form.invHours ?? 24),
                    }),
                  });
                  const data = (await res.json().catch(() => ({}))) as { invite?: Invite; error?: string };
                  if (res.ok && data.invite) {
                    toast(`Invite /${data.invite.code} created`);
                    setForm({});
                    const list = await fetch(`/api/guilds/${guildId}/invites`).then((r) => r.json());
                    setInvites(list.invites ?? []);
                    await refresh();
                  } else toast(data.error ?? "Could not create invite");
                }}
              >
                Generate
              </button>
            </div>
          </Card>
        )}
        <Card title="Active invites">
          {invites === null && <p className="text-sm text-muted">Loading…</p>}
          {invites?.length === 0 && <p className="text-sm text-muted">No invites yet.</p>}
          {invites?.map((inv) => (
            <div key={inv.code} className="flex flex-wrap items-center gap-2 border-b border-[var(--c-divider)] py-2 last:border-b-0">
              <code className="rounded bg-input px-1.5 py-0.5 text-sm text-accent">/{inv.code}</code>
              <span className="text-xs text-muted">
                #{boot.channels.find((c) => c.id === inv.channelId)?.name} · {inv.uses} uses{inv.maxUses ? ` / ${inv.maxUses}` : ""} · by {boot.members.find((m) => m.id === inv.inviterId)?.name}
                {inv.expiresAt ? ` · expires ${shortTime(inv.expiresAt)}` : ""}
              </span>
              <span className="ml-auto flex gap-1">
                <button
                  type="button"
                  className="rounded bg-input px-2 py-1 text-xs text-primary"
                  onClick={() => {
                    void navigator.clipboard?.writeText(inv.code).catch(() => {});
                    toast("Invite code copied");
                  }}
                >
                  Copy
                </button>
                {canManage && (
                  <button
                    type="button"
                    className="rounded bg-input px-2 py-1 text-xs text-danger"
                    onClick={async () => {
                      await fetch(`/api/invites/${inv.code}?guildId=${guildId}`, { method: "DELETE" });
                      const list = await fetch(`/api/guilds/${guildId}/invites`).then((r) => r.json());
                      setInvites(list.invites ?? []);
                      await refresh();
                    }}
                  >
                    Delete
                  </button>
                )}
              </span>
            </div>
          ))}
        </Card>
      </div>
    );
  }

  if (screen.section === "moderation") {
    return (
      <div>
        <PageTitle title="Moderation" desc="Tools to keep the server clean." />
        <Card title="Quick actions">
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" className={btnAlt} onClick={() => push({ kind: "guild", guildId, section: "members" })}>
              Members — kick
            </button>
            <button type="button" className={btnAlt} onClick={() => push({ kind: "guild", guildId, section: "bans" })}>
              Bans — unban
            </button>
            <button type="button" className={btnAlt} onClick={() => push({ kind: "guild", guildId, section: "audit-log" })}>
              Audit Log
            </button>
            <button type="button" className={btnAlt} onClick={() => push({ kind: "guild", guildId, section: "roles" })}>
              Roles & Permissions
            </button>
          </div>
        </Card>
        <Card title="Channel slowmode">
          {channels
            .filter((c) => c.type === "text" || c.type === "announcement")
            .map((c) => (
              <button key={c.id} type="button" className="flex w-full items-center gap-2 border-b border-[var(--c-divider)] py-2 text-left text-sm hover-row last:border-b-0" onClick={() => push({ kind: "channel", guildId, channelId: c.id, section: "overview" })}>
                <span className="flex-1 text-primary">#{c.name}</span>
                <span className="text-xs text-muted">{c.slowmodeSec ? `${c.slowmodeSec}s slowmode` : "No slowmode"}</span>
                <ChevronRight size={14} className="text-muted" />
              </button>
            ))}
        </Card>
        <AutoModCard guildId={guildId} />
        <TimeoutsCard guildId={guildId} />
        <ReportsCard guildId={guildId} />
      </div>
    );
  }

  if (screen.section === "screening") {
    return (
      <div>
        <PageTitle title="Member Screening" desc="New members must accept your rules before they can post." />
        <ScreeningCard guildId={guildId} />
      </div>
    );
  }

  if (screen.section === "raid") {
    return (
      <div>
        <PageTitle title="Raid Protection" desc="Slow down or stop mass joins during a raid." />
        <RaidCard guildId={guildId} />
      </div>
    );
  }

  if (screen.section === "events") {
    return (
      <div>
        <PageTitle title="Events" desc="Schedule voice or text events for the server." />
        <EventsCard guildId={guildId} />
      </div>
    );
  }

  if (screen.section === "audit-log") {
    const csvQs = new URLSearchParams({ format: "csv" });
    if (auditFilters.action) csvQs.set("action", auditFilters.action);
    if (auditFilters.actor) csvQs.set("actor", auditFilters.actor);
    if (auditFilters.from) csvQs.set("from", auditFilters.from);
    if (auditFilters.to) csvQs.set("to", auditFilters.to);
    const csvUrl = `/api/guilds/${guildId}/audit-log?${csvQs.toString()}`;
    return (
      <div>
        <div data-testid="audit-log-screen">
        <PageTitle title="Audit Log" desc="Who did what in this server." />
        <Card title="Filters">
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-muted">
              <span className="block">Action</span>
              <select
                data-testid="audit-filter-action"
                aria-label="Filter by action"
                value={auditFilters.action}
                onChange={(e) => setAuditFilters({ ...auditFilters, action: e.target.value })}
                className={`${inputCls} w-48`}
              >
                <option value="">All actions</option>
                {auditActions.map((a) => (
                  <option key={a} value={a}>
                    {a.toLowerCase().replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-muted">
              <span className="block">User</span>
              <select
                data-testid="audit-filter-user"
                aria-label="Filter by user"
                value={auditFilters.actor}
                onChange={(e) => setAuditFilters({ ...auditFilters, actor: e.target.value })}
                className={`${inputCls} w-40`}
              >
                <option value="">All users</option>
                {boot.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-muted">
              <span className="block">From</span>
              <input
                type="date"
                data-testid="audit-filter-from"
                aria-label="Filter from date"
                value={auditFilters.from}
                onChange={(e) => setAuditFilters({ ...auditFilters, from: e.target.value })}
                className={`${inputCls} w-40`}
              />
            </label>
            <label className="text-xs text-muted">
              <span className="block">To</span>
              <input
                type="date"
                data-testid="audit-filter-to"
                aria-label="Filter to date"
                value={auditFilters.to}
                onChange={(e) => setAuditFilters({ ...auditFilters, to: e.target.value })}
                className={`${inputCls} w-40`}
              />
            </label>
            <button
              type="button"
              data-testid="audit-filter-clear"
              className={btnAlt}
              onClick={() => setAuditFilters({ action: "", actor: "", from: "", to: "" })}
            >
              Clear
            </button>
            <a href={csvUrl} download data-testid="audit-export" className={btnAlt}>
              Export CSV
            </a>
          </div>
          <p className="mt-2 text-xs text-muted">
            {audit === null ? "Loading…" : `${audit.length} entr${audit.length === 1 ? "y" : "ies"} shown. Export uses the same filters.`}
          </p>
        </Card>
        <Card>
          {audit === null && <p className="text-sm text-muted">Loading…</p>}
          {audit?.length === 0 && <p className="text-sm text-muted">No entries (or you do not have View Audit Log).</p>}
          {audit?.map((a) => (
            <div key={a.id} className="border-b border-[var(--c-divider)] py-2.5 last:border-b-0">
              <p className="text-sm text-primary">
                <span className="font-semibold" style={{ color: boot.members.find((m) => m.id === a.actorId)?.color }}>
                  {boot.members.find((m) => m.id === a.actorId)?.name ?? a.actorId}
                </span>{" "}
                <span className="text-muted">{a.action.toLowerCase().replace(/_/g, " ")}</span> <span className="font-medium">{a.target}</span>
              </p>
              {a.detail && <p className="text-xs text-muted">{a.detail}</p>}
              <p className="text-[11px] text-muted">{new Date(a.ts).toLocaleString()}</p>
            </div>
          ))}
        </Card>
      </div>
      </div>
    );
  }

  if (screen.section === "integrations") {
    const webhooks = boot.webhooks.filter((w) => w.guildId === guildId);
    const bots = boot.bots;
    const cmds = boot.commands.filter((c) => c.guildId === null || c.guildId === guildId);
    return (
      <div>
        <PageTitle title="Integrations" desc="Webhooks, bots and slash commands." />
        <Card title="Webhooks">
          {webhooks.length === 0 && <p className="text-sm text-muted">No webhooks yet.</p>}
          {webhooks.map((w) => (
            <div key={w.id} className="flex flex-wrap items-center gap-2 border-b border-[var(--c-divider)] py-2 last:border-b-0">
              <span className="text-sm font-medium text-primary">{w.name}</span>
              <span className="text-xs text-muted">#{boot.channels.find((c) => c.id === w.channelId)?.name}</span>
              <code className="break-all rounded bg-input px-1.5 py-0.5 text-[11px] text-muted">
                POST /api/webhooks/{w.id}/{w.token}
              </code>
              <button
                type="button"
                className="ml-auto rounded bg-input px-2 py-1 text-xs text-danger"
                onClick={async () => {
                  const res = await fetch(`/api/webhooks/${w.id}`, { method: "DELETE" });
                  if (!res.ok) toast("You need Manage Webhooks");
                  await refresh();
                }}
              >
                Delete
              </button>
            </div>
          ))}
          {canWebhooks && (
            <div className="mt-3 flex flex-wrap gap-2">
              <input placeholder="Webhook name" value={form.whName ?? ""} onChange={(e) => setForm({ ...form, whName: e.target.value })} className={`${inputCls} flex-1`} />
              <select value={form.whCh ?? channels.find((c) => c.type === "text")?.id ?? ""} onChange={(e) => setForm({ ...form, whCh: e.target.value })} className={`${inputCls} w-40`} aria-label="Webhook channel">
                {channels
                  .filter((c) => c.type === "text")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.name}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className={btnCls}
                onClick={async () => {
                  const res = await fetch(`/api/guilds/${guildId}/webhooks`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ channelId: form.whCh ?? channels.find((c) => c.type === "text")?.id, name: form.whName }),
                  });
                  const data = (await res.json().catch(() => ({}))) as { error?: string };
                  if (res.ok) {
                    setForm({});
                    toast("Webhook created");
                    await refresh();
                  } else toast(data.error ?? "Could not create webhook");
                }}
              >
                Add Webhook
              </button>
            </div>
          )}
        </Card>
        <Card title="Bots">
          {bots.length === 0 && <p className="text-sm text-muted">No bots yet. Add one and give its token to your bot process.</p>}
          {bots.map((b) => (
            <div key={b.id} className="border-b border-[var(--c-divider)] py-2 last:border-b-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-primary">{b.name}</span>
                <span className="text-xs text-muted">member id: {b.id}</span>
                <span className="ml-auto flex gap-1">
                  <button type="button" className="rounded bg-input px-2 py-1 text-xs text-primary" onClick={async () => {
                    const res = await fetch("/api/bots", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: b.id }) });
                    if (res.ok) {
                      toast("Bot token rotated");
                      await refresh();
                    }
                  }}>
                    Rotate Token
                  </button>
                  <button type="button" className="rounded bg-input px-2 py-1 text-xs text-danger" onClick={async () => {
                    await fetch(`/api/bots?id=${b.id}`, { method: "DELETE" });
                    await refresh();
                  }}>
                    Delete
                  </button>
                </span>
              </div>
              <code className="mt-1 block break-all rounded bg-input px-2 py-1 text-[11px] text-muted">Authorization: Bearer {b.token}</code>
            </div>
          ))}
          <div className="mt-3 flex gap-2">
            <input placeholder="New bot name" value={form.botName ?? ""} onChange={(e) => setForm({ ...form, botName: e.target.value })} className={inputCls} />
            <button
              type="button"
              className={btnCls}
              onClick={async () => {
                const res = await fetch("/api/bots", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: form.botName, guildId }) });
                const data = (await res.json().catch(() => ({}))) as { error?: string };
                if (res.ok) {
                  setForm({});
                  toast("Bot created. Copy its token.");
                  await refresh();
                } else toast(data.error ?? "Could not create bot");
              }}
            >
              Create Bot
            </button>
          </div>
        </Card>
        <Card title="Slash commands">
          {cmds.map((c) => (
            <div key={c.id} className="flex items-center gap-2 border-b border-[var(--c-divider)] py-2 last:border-b-0">
              <span className="text-sm font-medium text-accent">/{c.name}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-muted">{c.description} → {c.response}</span>
              {!c.builtin && (boot.guildPermissions[guildId] ?? []).includes("MANAGE_GUILD") && (
                <button
                  type="button"
                  className="text-xs text-danger"
                  onClick={async () => {
                    await fetch(`/api/commands?id=${c.id}`, { method: "DELETE" });
                    await refresh();
                  }}
                >
                  Delete
                </button>
              )}
            </div>
          ))}
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <input placeholder="command name" value={form.cmdName ?? ""} onChange={(e) => setForm({ ...form, cmdName: e.target.value })} className={inputCls} />
            <input placeholder="description" value={form.cmdDesc ?? ""} onChange={(e) => setForm({ ...form, cmdDesc: e.target.value })} className={inputCls} />
            <input placeholder="response ({{args}}, {{name}})" value={form.cmdResp ?? ""} onChange={(e) => setForm({ ...form, cmdResp: e.target.value })} className={inputCls} />
          </div>
          <button
            type="button"
            className={`${btnCls} mt-2`}
            onClick={async () => {
              const res = await fetch("/api/commands", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ guildId, name: form.cmdName, description: form.cmdDesc, response: form.cmdResp }),
              });
              const data = (await res.json().catch(() => ({}))) as { error?: string };
              if (res.ok) {
                setForm({});
                toast("Command created");
                await refresh();
              } else toast(data.error ?? "Could not create command");
            }}
          >
            Add Command
          </button>
        </Card>
        <Card title="Incoming hookup for your existing bot">
          <p className="text-sm text-muted">
            Point your bot at <code className="text-accent">POST /api/bot/me</code> with its bearer token, then post to <code className="text-accent">POST /api/messages</code> and <code className="text-accent">POST /api/messages/react</code>. Full steps are in <code>docs/bot-workflow.md</code>.
          </p>
        </Card>
      </div>
    );
  }

  if (screen.section === "members") {
    const memberIds = [...new Set([guild.ownerId, ...roles.flatMap((r) => r.memberIds)])];
    const members = boot.members.filter((m) => memberIds.includes(m.id));
    return (
      <div>
        <PageTitle title="Members" desc={`${members.length} members in ${guild.name}`} />
        <Card>
          {members.map((m) => {
            const mRoles = roles.filter((r) => r.memberIds.includes(m.id) && r.id !== guildId);
            return (
              <div key={m.id} className="flex flex-wrap items-center gap-2 border-b border-[var(--c-divider)] py-2 last:border-b-0">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />
                <button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => ctx.openProfile(m.id, guildId)}>
                  {m.name}
                </button>
                {m.id === guild.ownerId && <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold">OWNER</span>}
                {m.bot && <span className="rounded bg-accent px-1 text-[10px] font-semibold text-white">BOT</span>}
                <span className="flex flex-wrap gap-1">
                  {mRoles.map((r) => (
                    <span key={r.id} className="rounded bg-input px-1.5 py-0.5 text-[11px]" style={{ color: r.color }}>
                      {r.name}
                    </span>
                  ))}
                </span>
                <span className="ml-auto flex gap-1">
                  {canRoles && (
                    <button type="button" className="rounded bg-input px-2 py-1 text-xs text-primary" onClick={() => ctx.openProfile(m.id, guildId)}>
                      Roles
                    </button>
                  )}
                  {m.id !== boot.me && (boot.guildPermissions[guildId] ?? []).includes("KICK_MEMBERS") && (
                    <button
                      type="button"
                      className="rounded bg-input px-2 py-1 text-xs text-danger"
                      onClick={async () => {
                        const res = await fetch(`/api/guilds/${guildId}/members/${m.id}`, {
                          method: "DELETE",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ reason: "Kicked from settings" }),
                        });
                        toast(res.ok ? `Kicked ${m.name}` : "Could not kick");
                        await refresh();
                      }}
                    >
                      Kick
                    </button>
                  )}
                </span>
              </div>
            );
          })}
        </Card>
      </div>
    );
  }

  if (screen.section === "bans") {
    return (
      <div>
        <PageTitle title="Bans" desc="People who cannot join this server." />
        {canBan && (
          <Card title="Ban someone">
            <div className="flex flex-wrap gap-2">
              <input placeholder="Member id or name" value={form.banName ?? ""} onChange={(e) => setForm({ ...form, banName: e.target.value })} className={`${inputCls} flex-1`} />
              <input placeholder="Reason" value={form.banReason ?? ""} onChange={(e) => setForm({ ...form, banReason: e.target.value })} className={`${inputCls} flex-1`} />
              <button
                type="button"
                className={btnDanger}
                onClick={async () => {
                  const name = (form.banName ?? "").trim();
                  if (!name) return;
                  const target = boot.members.find((m) => m.id === name || m.name.toLowerCase() === name.toLowerCase());
                  const res = await fetch(`/api/guilds/${guildId}/bans`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ memberId: target?.id ?? name, reason: form.banReason ?? "" }),
                  });
                  const data = (await res.json().catch(() => ({}))) as { error?: string };
                  if (res.ok) {
                    setForm({});
                    toast("Member banned");
                    const list = await fetch(`/api/guilds/${guildId}/bans`).then((r) => r.json());
                    setBans(list.bans ?? []);
                    await refresh();
                  } else toast(data.error ?? "Could not ban");
                }}
              >
                Ban
              </button>
            </div>
          </Card>
        )}
        <Card title="Ban list">
          {bans === null && <p className="text-sm text-muted">Loading…</p>}
          {bans?.length === 0 && <p className="text-sm text-muted">No bans.</p>}
          {bans?.map((b) => (
            <div key={b.memberId} className="flex items-center gap-2 border-b border-[var(--c-divider)] py-2 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-primary">{b.memberName}</p>
                <p className="text-xs text-muted">
                  {b.reason || "No reason"} · by {boot.members.find((m) => m.id === b.by)?.name ?? b.by} · {shortTime(b.ts)}
                </p>
              </div>
              {canBan && (
                <button
                  type="button"
                  className={btnAlt}
                  onClick={async () => {
                    const res = await fetch(`/api/guilds/${guildId}/bans?memberId=${encodeURIComponent(b.memberId)}`, { method: "DELETE" });
                    if (res.ok) toast(`Unbanned ${b.memberName}`);
                    const list = await fetch(`/api/guilds/${guildId}/bans`).then((r) => r.json());
                    setBans(list.bans ?? []);
                    await refresh();
                  }}
                >
                  Unban
                </button>
              )}
            </div>
          ))}
        </Card>
      </div>
    );
  }

  if (screen.section === "profile") {
    return (
      <div>
        <PageTitle title="Server Profile" desc="How this server shows up on invites and the server rail." />
        <Card>
          <div className="mb-4 flex items-center gap-3 rounded-lg p-4" style={{ background: guild.color }}>
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-black/20 text-2xl font-bold text-white">{guild.icon || guild.name.slice(0, 2).toUpperCase()}</span>
            <div>
              <p className="text-lg font-bold text-white">{form.name ?? guild.name}</p>
              <p className="text-sm text-white/85">{(form.description ?? guild.description) || "No description yet."}</p>
            </div>
          </div>
          <Field label="Description">
            <textarea value={form.description ?? guild.description} rows={3} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Banner colour">
            <input type="color" value={form.color ?? guild.color} onChange={(e) => setForm({ ...form, color: e.target.value })} className="mt-1 h-9 w-24 rounded bg-input" />
          </Field>
          <Toggle
            label="List in Server Discovery"
            hint="Anyone can find this server in Explore Servers and join it."
            checked={(form.discoverable ?? (guild.discoverable ? "1" : "")) === "1"}
            onChange={(v) => setForm({ ...form, discoverable: v ? "1" : "" })}
          />
          <Field label="Discovery tags (comma separated)">
            <input
              value={form.tags ?? (guild.tags ?? []).join(", ")}
              onChange={(e) => setForm({ ...form, tags: e.target.value })}
              placeholder="gaming, friends"
              data-testid="server-tags"
              className={inputCls}
            />
          </Field>
          <button
            type="button"
            className={btnCls}
            onClick={async () => {
              const res = await fetch(`/api/guilds/${guildId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  description: form.description ?? guild.description,
                  color: form.color ?? guild.color,
                  discoverable: (form.discoverable ?? (guild.discoverable ? "1" : "")) === "1",
                  tags: (form.tags ?? (guild.tags ?? []).join(", "))
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean),
                }),
              });
              if (res.ok) {
                toast("Server profile saved");
                setForm({});
                await refresh();
              } else toast("You need Manage Server to edit this");
            }}
          >
            Save Profile
          </button>
        </Card>
      </div>
    );
  }

  if (screen.section === "delete") {
    const isOwner = guild.ownerId === boot.me;
    return (
      <div>
        <PageTitle title="Delete Server" desc="This removes every channel, message, role and invite in this server." />
        <Card>
          {!isOwner && <p className="mb-2 text-sm text-muted">Only the server owner ({boot.members.find((m) => m.id === guild.ownerId)?.name}) can delete this server.</p>}
          <Field label={`Type "${guild.name}" to confirm`}>
            <input value={form.confirm ?? ""} onChange={(e) => setForm({ ...form, confirm: e.target.value })} className={inputCls} disabled={!isOwner} />
          </Field>
          <button
            type="button"
            className={btnDanger}
            disabled={!isOwner || form.confirm !== guild.name}
            onClick={async () => {
              const res = await fetch(`/api/guilds/${guildId}`, { method: "DELETE" });
              const data = (await res.json().catch(() => ({}))) as { error?: string };
              if (res.ok) {
                const fallback = boot.channels.find((c) => c.guildId === null && (boot.channelPermissions[c.id]?.length ?? 0) > 0);
                await refresh();
                selectGuild(null);
                if (fallback) selectChannel(fallback.id);
                toast("Server deleted");
                onClose();
              } else toast(data.error ?? "Could not delete server");
            }}
          >
            Delete Server
          </button>
        </Card>
      </div>
    );
  }

  return <PageTitle title="Server Settings" />;
}

/* ------------------------------------------------------------------ */
/* Role settings (nested)                                              */
/* ------------------------------------------------------------------ */

function RoleScreen({
  screen,
  push,
  replace,
}: {
  screen: Extract<SettingsScreen, { kind: "role" }>;
  push: (s: SettingsScreen) => void;
  replace: (s: SettingsScreen) => void;
}) {
  const { boot, refresh, toast } = useApp();
  const role = boot.roles.find((r) => r.id === screen.roleId);
  const [form, setForm] = useState<Record<string, string>>({});
  const guildId = screen.guildId;
  const members = boot.members.filter((m) => boot.roles.some((r) => r.guildId === guildId && r.memberIds.includes(m.id)));
  const canEdit = (boot.guildPermissions[guildId] ?? []).includes("MANAGE_ROLES");

  if (!role) return <PageTitle title="Role not found" />;
  const editable = canEdit && !role.managed && role.id !== guildId;
  const editablePerms = canEdit && role.id !== guildId;

  if (!screen.sub) {
    return (
      <div>
        <PageTitle title={role.name} desc={role.id === guildId ? "The default role for everyone in the server." : "Choose what to edit for this role."} />
        <div className="space-y-2">
          {(
            [
              ["permissions", "Permissions", `${role.permissions.includes("ADMINISTRATOR") ? "Administrator" : `${role.permissions.length} allowed`}`],
              ["display", "Colour & Display", `Colour ${role.color}`],
              ["members", "Members", `${role.memberIds.length} members`],
            ] as const
          ).map(([sub, label, hint]) => (
            <button
              key={sub}
              type="button"
              onClick={() => push({ ...screen, sub })}
              className="flex w-full items-center gap-3 rounded-lg border border-[var(--c-divider)] bg-[var(--c-side)] px-4 py-3 text-left hover-row ring-accent"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-primary">{label}</span>
                <span className="block text-xs text-muted">{hint}</span>
              </span>
              <ChevronRight size={16} className="text-muted" />
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (screen.sub === "permissions") {
    const toggle = async (key: string) => {
      const next = role.permissions.includes(key) ? role.permissions.filter((p) => p !== key) : [...role.permissions, key];
      const res = await fetch(`/api/guilds/${guildId}/roles/${role.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: next }),
      });
      if (!res.ok) toast("You need Manage Roles to change this");
      await refresh();
    };
    return (
      <div>
        <PageTitle title={`@${role.name} permissions`} desc="Server-level permissions. Channel and category overrides can allow or deny them again further down." />
        {role.managed && <p className="mb-3 rounded bg-input p-2 text-xs text-muted">This role is managed by Nexus and cannot be edited.</p>}
        <div className="mb-4 rounded-lg border border-[var(--c-divider)] bg-[var(--c-side)] p-3 text-xs text-muted">
          <p className="font-semibold text-primary">Three states on every permission</p>
          <p className="mt-1">
            <span className="mr-1 rounded bg-[var(--c-online)] px-1.5 py-0.5 text-white">Allow</span> here turns the permission on for this role.{" "}
            <span className="mx-1 rounded bg-input px-1.5 py-0.5">Inherit</span> leaves it to @everyone (default).{" "}
            <span className="mx-1 rounded bg-[var(--c-danger)] px-1.5 py-0.5 text-white">Deny</span> is set on channel and category overwrites, where you see all three buttons for each permission.
          </p>
        </div>
        {PERM_GROUPS.map((group) => {
          const perms = PERMISSIONS.filter((p) => p.group === group);
          if (!perms.length) return null;
          return (
            <Card key={group} title={`${group} Permissions`}>
              {perms.map((p) => {
                const allowed = role.permissions.includes(p.key);
                return (
                  <div key={p.key} className="flex items-center gap-3 border-b border-[var(--c-divider)] py-2.5 last:border-b-0">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-primary">{p.label}</p>
                      <p className="text-xs text-muted">{p.description}</p>
                      {p.key === "ADMINISTRATOR" && allowed && <p className="text-xs font-medium text-danger">Administrator grants every permission and bypasses all channel overrides.</p>}
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={allowed}
                      aria-label={`${p.label} for ${role.name}`}
                      disabled={!editablePerms}
                      onClick={() => void toggle(p.key)}
                      className={`h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors disabled:opacity-40 ${allowed ? "bg-[var(--c-online)]" : "bg-[var(--c-divider)]"}`}
                    >
                      <span className={`block h-5 w-5 rounded-full bg-white transition-transform ${allowed ? "translate-x-5" : "translate-x-0"}`} />
                    </button>
                  </div>
                );
              })}
            </Card>
          );
        })}
        {!editablePerms && <p className="text-sm text-muted">You need Manage Roles to change this role.</p>}
      </div>
    );
  }

  if (screen.sub === "display") {
    return (
      <div>
        <PageTitle title={`@${role.name} — Colour & Display`} />
        <Card>
          <Field label="Role name">
            <input value={form.name ?? role.name} disabled={!editable} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Role colour">
            <div className="mt-1 flex items-center gap-2">
              <input type="color" value={form.color ?? role.color} disabled={!editable} onChange={(e) => setForm({ ...form, color: e.target.value })} className="h-9 w-16 rounded bg-input" />
              <input value={form.color ?? role.color} disabled={!editable} onChange={(e) => setForm({ ...form, color: e.target.value })} className={inputCls} />
            </div>
          </Field>
          <Toggle label="Display separately from online members" checked={form.hoist ? form.hoist === "1" : role.hoist} onChange={(v) => setForm({ ...form, hoist: v ? "1" : "0" })} />
          <Toggle label="Allow anyone to @mention this role" checked={form.mentionable ? form.mentionable === "1" : role.mentionable} onChange={(v) => setForm({ ...form, mentionable: v ? "1" : "0" })} />
          {editable && (
            <button
              type="button"
              className={`${btnCls} mt-3`}
              onClick={async () => {
                const res = await fetch(`/api/guilds/${guildId}/roles/${role.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    name: form.name ?? role.name,
                    color: form.color ?? role.color,
                    hoist: form.hoist ? form.hoist === "1" : role.hoist,
                    mentionable: form.mentionable ? form.mentionable === "1" : role.mentionable,
                  }),
                });
                if (res.ok) {
                  toast("Role saved");
                  setForm({});
                  await refresh();
                } else toast("Could not save role");
              }}
            >
              Save Role
            </button>
          )}
          {editable && (
            <button
              type="button"
              className={`${btnDanger} mt-3 sm:ml-2`}
              onClick={async () => {
                const res = await fetch(`/api/guilds/${guildId}/roles/${role.id}`, { method: "DELETE" });
                if (res.ok) {
                  toast("Role deleted");
                  await refresh();
                  replace({ kind: "guild", guildId, section: "roles" });
                } else toast("Could not delete role");
              }}
            >
              Delete Role
            </button>
          )}
          {!editable && <p className="mt-3 text-sm text-muted">This role cannot be edited here.</p>}
        </Card>
      </div>
    );
  }

  // members
  return (
    <div>
      <PageTitle title={`@${role.name} — Members`} desc="Tick members to give them this role." />
      <Card>
        {members.map((m) => {
          const has = role.memberIds.includes(m.id);
          return (
            <label key={m.id} className="flex cursor-pointer items-center gap-3 border-b border-[var(--c-divider)] py-2 last:border-b-0">
              <input
                type="checkbox"
                checked={has}
                disabled={!canEdit || role.id === guildId}
                onChange={async (e) => {
                  const res = await fetch(`/api/guilds/${guildId}/roles/${role.id}/members`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ memberId: m.id, add: e.target.checked }),
                  });
                  if (!res.ok) toast("Could not update member roles");
                  await refresh();
                }}
              />
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />
              <span className="text-sm text-primary">{m.name}</span>
              {m.bot && <span className="rounded bg-accent px-1 text-[10px] font-semibold text-white">BOT</span>}
            </label>
          );
        })}
        {role.id === guildId && <p className="mt-2 text-xs text-muted">@everyone already includes all server members.</p>}
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Channel settings                                                    */
/* ------------------------------------------------------------------ */

function ChannelScreen({
  screen,
  onClose,
  openSettings,
}: {
  screen: Extract<SettingsScreen, { kind: "channel" }>;
  onClose: () => void;
  openSettings: (s: SettingsScreen) => void;
}) {
  const { boot, refresh, toast, selectChannel, selectGuild, openModal } = useApp();
  const { guildId, channelId } = screen;
  const channel = boot.channels.find((c) => c.id === channelId);
  const guild = boot.guilds.find((g) => g.id === guildId);
  const [form, setForm] = useState<Record<string, string>>({});
  const canManage = (boot.channelPermissions[channelId] ?? []).includes("MANAGE_CHANNELS") || (boot.channelPermissions[channelId] ?? []).includes("MANAGE_THREADS");
  const canManageRoles = (boot.guildPermissions[guildId] ?? []).includes("MANAGE_ROLES");
  const canWebhooks = (boot.channelPermissions[channelId] ?? []).includes("MANAGE_WEBHOOKS");

  if (!channel || !guild) return <PageTitle title="Channel not found" />;

  if (screen.section === "overview") {
    const categories = boot.categories.filter((c) => c.guildId === guildId);
    const isThread = channel.type === "thread";
    return (
      <div>
        <PageTitle title={`#${channel.name}`} desc={`Channel settings in ${guild.name}`} />
        <Card>
          <Field label="Channel name">
            <input value={form.name ?? channel.name} disabled={!canManage} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
          </Field>
          {!isThread && (
            <>
              <Field label="Topic">
                <textarea value={form.topic ?? channel.topic} disabled={!canManage} rows={2} onChange={(e) => setForm({ ...form, topic: e.target.value })} className={inputCls} />
              </Field>
              {channel.type === "forum" && (
                <>
                  <Field label="Forum tags" hint="Comma separated, for example: help, bug, show-and-tell. Members pick tags when they make a post.">
                    <input
                      value={form.forumTags ?? (channel.forumTags ?? []).join(", ")}
                      disabled={!canManage}
                      data-testid="forum-tags-input"
                      onChange={(e) => setForm({ ...form, forumTags: e.target.value })}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Default sort">
                    <select
                      value={form.forumSort ?? channel.forumSort ?? "activity"}
                      disabled={!canManage}
                      data-testid="forum-sort-select"
                      onChange={(e) => setForm({ ...form, forumSort: e.target.value })}
                      className={inputCls}
                    >
                      <option value="activity">Latest activity</option>
                      <option value="latest">Newest posts</option>
                    </select>
                  </Field>
                  <Field label="Archive posts after inactivity" hint="Posts with no new messages for this long are archived automatically.">
                    <select
                      data-testid="forum-archive-select"
                      value={String(form.forumArchiveHours ?? channel.forumArchiveHours ?? 0)}
                      disabled={!canManage}
                      onChange={(e) => setForm({ ...form, forumArchiveHours: e.target.value })}
                      className={inputCls}
                    >
                      <option value="0">Off</option>
                      <option value="24">1 day</option>
                      <option value="72">3 days</option>
                      <option value="168">7 days</option>
                      <option value="336">2 weeks</option>
                      <option value="720">30 days</option>
                    </select>
                  </Field>
                </>
              )}
              {(channel.type === "text" || channel.type === "announcement") && (
                <Field label="Thread tags" hint="Comma separated tags members can add to threads here, for example: question, solved. Leave empty to allow any tag.">
                  <input
                    data-testid="thread-tags-input"
                    value={form.threadTags ?? (channel.threadTags ?? []).join(", ")}
                    disabled={!canManage}
                    onChange={(e) => setForm({ ...form, threadTags: e.target.value })}
                    className={inputCls}
                  />
                </Field>
              )}
              <Field label="Slowmode" hint="Members without Manage Messages must wait this long between messages. The send box shows a countdown.">
                {(() => {
                  const cur = Number(form.slowmode ?? channel.slowmodeSec ?? 0);
                  return (
                    <select
                      data-testid="slowmode-select"
                      aria-label="Slowmode"
                      value={String(cur)}
                      disabled={!canManage}
                      onChange={(e) => setForm({ ...form, slowmode: e.target.value })}
                      className={inputCls}
                    >
                      {!SLOWMODE_PRESETS.some(([v]) => v === cur) && <option value={String(cur)}>{cur} seconds</option>}
                      {SLOWMODE_PRESETS.map(([v, label]) => (
                        <option key={v} value={String(v)}>
                          {label}
                        </option>
                      ))}
                    </select>
                  );
                })()}
              </Field>
              <Field label="Category" hint="Channel permissions inherit from the category, which inherits from the server.">
                <select value={form.categoryId ?? (channel.categoryId ?? "")} disabled={!canManage} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className={inputCls}>
                  {!channel.categoryId && <option value="">No category</option>}
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              {canManage && (
                <button
                  type="button"
                  className={btnCls}
                  onClick={async () => {
                    const res = await fetch(`/api/channels/${channelId}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        name: form.name ?? channel.name,
                        topic: form.topic ?? channel.topic,
                        slowmodeSec: Number(form.slowmode ?? channel.slowmodeSec ?? 0),
                        categoryId: form.categoryId !== undefined ? form.categoryId || null : undefined,
                        forumTags: form.forumTags !== undefined && channel.type === "forum" ? form.forumTags.split(",").map((t) => t.trim()).filter(Boolean) : undefined,
                        forumSort: channel.type === "forum" ? form.forumSort ?? channel.forumSort ?? "activity" : undefined,
                        forumArchiveHours: channel.type === "forum" ? Number(form.forumArchiveHours ?? channel.forumArchiveHours ?? 0) : undefined,
                        threadTags: channel.type === "text" || channel.type === "announcement" ? (form.threadTags ?? (channel.threadTags ?? []).join(", ")).split(",").map((t) => t.trim()).filter(Boolean) : undefined,
                      }),
                    });
                    const data = (await res.json().catch(() => ({}))) as { error?: string };
                    if (res.ok) {
                      toast("Channel saved");
                      setForm({});
                      await refresh();
                    } else toast(data.error ?? "Could not save channel");
                  }}
                >
                  Save Changes
                </button>
              )}
              {canManageRoles && (
                <button type="button" className={`${btnAlt} mt-3 sm:ml-2`} onClick={() => openSettings({ kind: "channel", guildId, channelId, section: "permissions" })}>
                  Edit Permissions
                </button>
              )}
            </>
          )}
          {!isThread && channel.type === "announcement" && <AnnouncementFollowersCard channelId={channelId} />}
          {!isThread && channel.type !== "thread" && <AnnouncementFollowCard channelId={channelId} />}
          {isThread && <p className="text-sm text-muted">This is a thread in #{boot.channels.find((c) => c.id === channel.parentId)?.name}. Permissions come from the parent channel.</p>}
        </Card>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" className={btnAlt} onClick={() => openSettings({ kind: "channel", guildId, channelId, section: "invites" })}>
            Invites
          </button>
          <button type="button" className={btnAlt} onClick={() => openModal({ kind: "invite", guildId, channelId })}>
            Invite People
          </button>
        </div>
      </div>
    );
  }

  if (screen.section === "permissions") {
    return (
      <div>
        <PageTitle
          title={`#${channel.name} permissions`}
          desc={
            channel.type === "thread"
              ? "Threads inherit from their parent channel, then this override."
              : channel.categoryId
                ? `This channel inherits from the category "${boot.categories.find((c) => c.id === channel.categoryId)?.name}", which inherits from the server.`
                : "This channel has no category, so it inherits straight from the server."
          }
        />
        <PermissionMatrix targetId={channelId} targetKind="channel" guildId={guildId} />
      </div>
    );
  }

  if (screen.section === "invites") {
    const invites = boot.invites.filter((i) => i.guildId === guildId && i.channelId === channelId);
    return (
      <div>
        <PageTitle title={`#${channel.name} invites`} />
        <Card>
          {invites.length === 0 && <p className="text-sm text-muted">No invites point at this channel.</p>}
          {invites.map((inv) => (
            <div key={inv.code} className="flex items-center gap-2 border-b border-[var(--c-divider)] py-2 last:border-b-0">
              <code className="rounded bg-input px-1.5 py-0.5 text-sm text-accent">/{inv.code}</code>
              <span className="text-xs text-muted">{inv.uses} uses{inv.maxUses ? ` / ${inv.maxUses}` : ""}</span>
              <button
                type="button"
                className="ml-auto rounded bg-input px-2 py-1 text-xs text-primary"
                onClick={() => {
                  void navigator.clipboard?.writeText(inv.code).catch(() => {});
                  toast("Invite code copied");
                }}
              >
                Copy
              </button>
            </div>
          ))}
          <button type="button" className={`${btnCls} mt-3`} onClick={() => openModal({ kind: "invite", guildId, channelId })}>
            Create Invite
          </button>
        </Card>
      </div>
    );
  }

  if (screen.section === "webhooks") {
    const webhooks = boot.webhooks.filter((w) => w.channelId === channelId);
    return (
      <div>
        <PageTitle title={`#${channel.name} webhooks`} desc="Post messages into this channel from scripts." />
        <Card>
          {webhooks.length === 0 && <p className="text-sm text-muted">No webhooks in this channel.</p>}
          {webhooks.map((w) => (
            <div key={w.id} className="border-b border-[var(--c-divider)] py-2 last:border-b-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-primary">{w.name}</span>
                <button
                  type="button"
                  className="ml-auto rounded bg-input px-2 py-1 text-xs text-danger"
                  onClick={async () => {
                    const res = await fetch(`/api/webhooks/${w.id}`, { method: "DELETE" });
                    if (!res.ok) toast("You need Manage Webhooks");
                    await refresh();
                  }}
                >
                  Delete
                </button>
              </div>
              <code className="mt-1 block break-all rounded bg-input px-2 py-1 text-[11px] text-muted">POST /api/webhooks/{w.id}/{w.token}</code>
            </div>
          ))}
          {canWebhooks && (
            <div className="mt-3 flex gap-2">
              <input placeholder="Webhook name" value={form.whName ?? ""} onChange={(e) => setForm({ ...form, whName: e.target.value })} className={inputCls} />
              <button
                type="button"
                className={btnCls}
                onClick={async () => {
                  const res = await fetch(`/api/guilds/${guildId}/webhooks`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ channelId, name: form.whName }),
                  });
                  const data = (await res.json().catch(() => ({}))) as { error?: string };
                  if (res.ok) {
                    setForm({});
                    toast("Webhook created");
                    await refresh();
                  } else toast(data.error ?? "Could not create webhook");
                }}
              >
                Create Webhook
              </button>
            </div>
          )}
        </Card>
      </div>
    );
  }

  if (screen.section === "delete") {
    return (
      <div>
        <PageTitle title={`Delete #${channel.name}`} desc="This removes the channel and all of its messages." />
        <Card>
          <Field label={`Type "${channel.name}" to confirm`}>
            <input value={form.confirm ?? ""} onChange={(e) => setForm({ ...form, confirm: e.target.value })} className={inputCls} />
          </Field>
          <button
            type="button"
            className={btnDanger}
            disabled={form.confirm !== channel.name}
            onClick={async () => {
              const res = await fetch(`/api/channels/${channelId}`, { method: "DELETE" });
              const data = (await res.json().catch(() => ({}))) as { error?: string };
              if (res.ok) {
                toast("Channel deleted");
                await refresh();
                const fallback = boot.channels.find((c) => c.guildId === guildId && c.id !== channelId && c.type === "text" && (boot.channelPermissions[c.id] ?? []).includes("VIEW_CHANNEL"));
                if (fallback) selectChannel(fallback.id);
                onClose();
              } else toast(data.error ?? "Could not delete channel");
            }}
          >
            Delete Channel
          </button>
        </Card>
      </div>
    );
  }

  return <PageTitle title="Channel Settings" />;
}

/* ------------------------------------------------------------------ */
/* Category settings                                                   */
/* ------------------------------------------------------------------ */

function CategoryScreen({
  screen,
  onClose,
  openSettings,
}: {
  screen: Extract<SettingsScreen, { kind: "category" }>;
  onClose: () => void;
  openSettings: (s: SettingsScreen) => void;
}) {
  const { boot, refresh, toast, selectGuild } = useApp();
  const { guildId, categoryId } = screen;
  const cat = boot.categories.find((c) => c.id === categoryId);
  const [name, setName] = useState(cat?.name ?? "");
  const [confirm, setConfirm] = useState("");
  const channels = boot.channels.filter((c) => c.categoryId === categoryId);
  if (!cat) return <PageTitle title="Category not found" />;

  if (screen.section === "overview") {
    return (
      <div>
        <PageTitle title={cat.name} desc="Category settings. Category permissions override the server and pass down to every channel inside." />
        <Card>
          <Field label="Category name">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </Field>
          <button
            type="button"
            className={btnCls}
            onClick={async () => {
              const res = await fetch(`/api/categories/${categoryId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name }),
              });
              if (res.ok) {
                toast("Category saved");
                await refresh();
              } else toast("You need Manage Channels to rename this");
            }}
          >
            Save Changes
          </button>
        </Card>
        <Card title="Channels in this category">
          {channels.length === 0 && <p className="text-sm text-muted">No channels.</p>}
          {channels.map((c) => (
            <button
              key={c.id}
              type="button"
              className="flex w-full items-center gap-2 border-b border-[var(--c-divider)] py-2 text-left text-sm hover-row last:border-b-0"
              onClick={() => openSettings({ kind: "channel", guildId, channelId: c.id, section: "permissions" })}
            >
              <span className="flex-1 text-primary">#{c.name}</span>
              <span className="text-xs text-muted">Channel permissions</span>
              <ChevronRight size={14} className="text-muted" />
            </button>
          ))}
        </Card>
      </div>
    );
  }

  if (screen.section === "permissions") {
    return (
      <div>
        <PageTitle title={`${cat.name} permissions`} desc="These overwrites sit between the server roles and each channel." />
        <PermissionMatrix targetId={categoryId} targetKind="category" guildId={guildId} />
      </div>
    );
  }

  if (screen.section === "delete") {
    return (
      <div>
        <PageTitle title={`Delete ${cat.name}`} desc="Channels inside stay, but move to no category." />
        <Card>
          <Field label={`Type "${cat.name}" to confirm`}>
            <input value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputCls} />
          </Field>
          <button
            type="button"
            className={btnDanger}
            disabled={confirm !== cat.name}
            onClick={async () => {
              const res = await fetch(`/api/categories/${categoryId}`, { method: "DELETE" });
              if (res.ok) {
                toast("Category deleted");
                await refresh();
                selectGuild(guildId);
                onClose();
              } else toast("Could not delete category");
            }}
          >
            Delete Category
          </button>
        </Card>
      </div>
    );
  }

  return <PageTitle title="Category Settings" />;
}


type AuthMe = {
  actor: string;
  session: boolean;
  user: { id: string; name: string; email: string; totpEnabled: boolean; signedIn: boolean } | null;
};

function AccountAuthCard() {
  const { toast, refresh } = useApp();
  const [info, setInfo] = useState<AuthMe | null>(null);
  const load = async () => {
    try {
      const res = await fetch("/api/auth/me");
      if (res.ok) setInfo((await res.json()) as AuthMe);
    } catch {
      /* ignore */
    }
  };
  useEffect(() => {
    void load();
  }, []);
  return (
    <Card title="Sign in & security">
      {!info ? (
        <p className="text-sm text-muted">Checking sign-in…</p>
      ) : info.session && info.user ? (
        <>
          <p className="text-sm text-primary">
            Signed in as <strong>{info.user.name}</strong> ({info.user.email}).
          </p>
          <button
            type="button"
            data-testid="logout-button"
            className={`${btnAlt} mt-3`}
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
              toast("Logged out");
              window.location.href = "/login";
            }}
          >
            Log out
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-primary">
            You are using the demo user. Sign in with a real account, or create one with an invite code.
          </p>
          <p className="mt-1 text-xs text-muted">
            Seeded demo accounts: zac@nexus.local (You), kai@nexus.local, mira@nexus.local and the other human members, password{" "}
            <code className="rounded bg-input px-1">nexus-demo</code>.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="go-login"
              className={btnCls}
              onClick={() => {
                window.location.href = "/login";
              }}
            >
              Sign in or create account
            </button>
            <button type="button" className={btnAlt} onClick={() => void (load(), refresh())}>
              Refresh
            </button>
          </div>
        </>
      )}
    </Card>
  );
}

function TwoFactorCard() {
  const { boot, refresh, toast } = useApp();
  const enabled = boot.settings.twoFactor.enabled && boot.settings.twoFactor.method === "totp";
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function callTwoFa(body: Record<string, unknown>): Promise<{ ok: boolean; data: Record<string, unknown> }> {
    const res = await fetch("/api/auth/2fa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { ok: res.ok, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
  }

  return (
    <Card title="Two-Factor Authentication (2FA)">
      <p className="mb-3 text-sm text-primary">
        {enabled ? "2FA is on. New sign-ins need a 6-digit code from your authenticator app." : "Add a 6-digit code from an authenticator app (Google Authenticator, Aegis, 1Password) to new sign-ins."}
      </p>
      {!enabled && !setup && (
        <button
          type="button"
          className={btnCls}
          data-testid="twofa-setup"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const { ok, data } = await callTwoFa({ action: "setup" });
            setBusy(false);
            if (ok) {
              setSetup({ secret: String(data.secret), otpauthUrl: String(data.otpauthUrl) });
            } else {
              toast(String(data.error ?? "Could not start 2FA setup"));
            }
          }}
        >
          Set up authenticator app
        </button>
      )}
      {!enabled && setup && (
        <div className="space-y-2" data-testid="twofa-setup-box">
          <p className="text-xs text-muted">Add this secret to your authenticator app (or paste the otpauth link):</p>
          <code className="block break-all rounded bg-input px-2 py-1.5 text-xs text-primary" data-testid="twofa-secret">{setup.secret}</code>
          <code className="block break-all rounded bg-input px-2 py-1.5 text-[11px] text-muted">{setup.otpauthUrl}</code>
          <Field label="6-digit code from the app">
            <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} placeholder="123456" className={inputCls} />
          </Field>
          <button
            type="button"
            className={btnCls}
            data-testid="twofa-enable"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const { ok, data } = await callTwoFa({ action: "enable", code });
              setBusy(false);
              if (ok) {
                setSetup(null);
                setCode("");
                toast("Two-factor login is on");
                await refresh();
              } else {
                toast(String(data.error ?? "Could not enable 2FA"));
              }
            }}
          >
            Turn on 2FA
          </button>
        </div>
      )}
      {enabled && (
        <div className="space-y-2">
          <Field label="Code from your app (to turn 2FA off)">
            <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} placeholder="123456" className={inputCls} />
          </Field>
          <button
            type="button"
            className={btnAlt}
            data-testid="twofa-disable"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const { ok, data } = await callTwoFa({ action: "disable", code });
              setBusy(false);
              if (ok) {
                setCode("");
                toast("Two-factor login is off");
                await refresh();
              } else {
                toast(String(data.error ?? "Could not turn off 2FA"));
              }
            }}
          >
            Turn off 2FA
          </button>
        </div>
      )}
    </Card>
  );
}

function BrowserNotificationCard() {
  const [perm, setPerm] = useState<NotifyPermission>("unsupported");
  useEffect(() => {
    setPerm(notificationPermission());
  }, []);
  return (
    <Card title="Browser notifications">
      <p className="mb-2 text-sm text-muted">
        {perm === "granted"
          ? "Browser notifications are allowed. Mentions, replies and direct messages show a notification and play a sound when the matching switches above are on."
          : perm === "denied"
            ? "Notifications are blocked for this site in your browser settings. Allow them in the address bar or site settings."
            : perm === "unsupported"
              ? "This browser does not support desktop notifications."
              : "Allow Nexus to show desktop notifications for mentions, replies and direct messages."}
      </p>
      <div className="flex flex-wrap gap-2">
        {perm !== "granted" && perm !== "unsupported" && (
          <button
            type="button"
            data-testid="enable-browser-notifications"
            className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white"
            onClick={async () => setPerm(await requestNotificationPermission())}
          >
            Enable browser notifications
          </button>
        )}
        <button
          type="button"
          data-testid="test-sound"
          className="rounded bg-input px-3 py-1.5 text-sm text-primary"
          onClick={() => playPing("mention")}
        >
          Play test sound
        </button>
      </div>
    </Card>
  );
}

function AutoModCard({ guildId }: { guildId: string }) {
  const { boot, refresh, toast, canGuild } = useApp();
  const canEdit = canGuild(guildId, "MANAGE_GUILD");
  const cfg: AutoModConfig = boot.automod?.[guildId] ?? {
    enabled: false,
    blockedWords: [],
    mentionLimit: 0,
    inviteLinks: false,
    spamWindowSec: 10,
    spamLimit: 0,
  };
  const [enabled, setEnabled] = useState(cfg.enabled);
  const [words, setWords] = useState(cfg.blockedWords.join("\n"));
  const [inviteLinks, setInviteLinks] = useState(cfg.inviteLinks);
  const [mentionLimit, setMentionLimit] = useState(String(cfg.mentionLimit));
  const [spamLimit, setSpamLimit] = useState(String(cfg.spamLimit));
  const [spamWindowSec, setSpamWindowSec] = useState(String(cfg.spamWindowSec));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const next: AutoModConfig = boot.automod?.[guildId] ?? cfg;
    setEnabled(next.enabled);
    setWords(next.blockedWords.join("\n"));
    setInviteLinks(next.inviteLinks);
    setMentionLimit(String(next.mentionLimit));
    setSpamLimit(String(next.spamLimit));
    setSpamWindowSec(String(next.spamWindowSec));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guildId]);
  const save = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/guilds/${guildId}/automod`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          blockedWords: words.split(/[\n,]/),
          inviteLinks,
          mentionLimit: Number(mentionLimit) || 0,
          spamLimit: Number(spamLimit) || 0,
          spamWindowSec: Number(spamWindowSec) || 10,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        toast("AutoMod saved");
        await refresh();
      } else toast(data.error ?? "You need Manage Server to change AutoMod");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="AutoMod">
      <p className="mb-2 text-xs text-muted">
        {canEdit
          ? "Blocked messages are rejected when someone sends them. Put one word or phrase per line."
          : "You need Manage Server to change AutoMod."}
      </p>
      <Toggle label="AutoMod on" checked={enabled} onChange={(v) => canEdit && setEnabled(v)} />
      <Toggle label="Block invite links" checked={inviteLinks} onChange={(v) => canEdit && setInviteLinks(v)} />
      <Field label="Blocked words (one per line)">
        <textarea
          value={words}
          onChange={(e) => setWords(e.target.value)}
          rows={3}
          disabled={!canEdit}
          data-testid="automod-words"
          className={inputCls}
          placeholder={"badword\nscam link"}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Max mentions (0 = off)">
          <input value={mentionLimit} onChange={(e) => setMentionLimit(e.target.value)} inputMode="numeric" disabled={!canEdit} className={inputCls} />
        </Field>
        <Field label="Max messages per window (0 = off)">
          <input value={spamLimit} onChange={(e) => setSpamLimit(e.target.value)} inputMode="numeric" disabled={!canEdit} className={inputCls} />
        </Field>
        <Field label="Spam window (seconds)">
          <input value={spamWindowSec} onChange={(e) => setSpamWindowSec(e.target.value)} inputMode="numeric" disabled={!canEdit} className={inputCls} />
        </Field>
      </div>
      <button type="button" onClick={() => void save()} disabled={!canEdit || busy} data-testid="automod-save" className={btnCls}>
        {busy ? "Saving…" : "Save AutoMod"}
      </button>
    </Card>
  );
}

function TimeoutsCard({ guildId }: { guildId: string }) {
  const { boot, refresh, toast, canGuild } = useApp();
  const canMod = canGuild(guildId, "MODERATE_MEMBERS");
  const now = Date.now();
  const timeouts = boot.timeouts.filter((t) => t.guildId === guildId && new Date(t.until).getTime() > now);
  return (
    <Card title="Timeouts">
      <p className="mb-2 text-xs text-muted">
        Timeout a member from the member list (right-click → Timeout…; on a phone, press and hold). Timed-out members cannot send messages or react.
      </p>
      <div data-testid="timeouts-list">
        {timeouts.length === 0 && <p className="text-sm text-muted">No active timeouts.</p>}
        {timeouts.map((t) => (
          <div key={t.memberId} className="flex items-center gap-2 border-b border-[var(--c-divider)] py-2 last:border-b-0">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-primary">{boot.members.find((m) => m.id === t.memberId)?.name ?? t.memberId}</p>
              <p className="text-xs text-muted">
                Until {new Date(t.until).toLocaleString()} · by {boot.members.find((m) => m.id === t.by)?.name ?? t.by}
                {t.reason ? ` · ${t.reason}` : ""}
              </p>
            </div>
            {canMod && (
              <button
                type="button"
                className={btnAlt}
                onClick={async () => {
                  const res = await fetch(`/api/guilds/${guildId}/timeouts?memberId=${encodeURIComponent(t.memberId)}`, { method: "DELETE" });
                  if (!res.ok) toast("Could not remove the timeout");
                  await refresh();
                }}
              >
                Remove
              </button>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

function EventsCard({ guildId }: { guildId: string }) {
  const { boot, refresh, toast, canGuild } = useApp();
  const canEdit = canGuild(guildId, "MANAGE_GUILD");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [channelId, setChannelId] = useState("");
  const [busy, setBusy] = useState(false);
  const events = (boot.events ?? []).filter((ev) => ev.guildId === guildId).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const channels = boot.channels.filter((c) => c.guildId === guildId && (c.type === "voice" || c.type === "stage" || c.type === "text" || c.type === "announcement"));
  const create = async () => {
    if (!title.trim() || !startsAt) {
      toast("Add an event title and start time");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/scheduled-events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guildId,
          title: title.trim(),
          description: description.trim(),
          startsAt: new Date(startsAt).toISOString(),
          channelId: channelId || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        toast("Event created");
        setTitle("");
        setDescription("");
        setStartsAt("");
        setChannelId("");
        await refresh();
      } else toast(data.error ?? "Could not create the event");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Card title="Upcoming and past events">
        {events.length === 0 && <p className="text-sm text-muted">No events yet.</p>}
        {events.map((ev) => {
          const on = ev.interested.includes(boot.me);
          return (
            <div key={ev.id} className="flex flex-wrap items-center gap-2 border-b border-[var(--c-divider)] py-2 last:border-b-0" data-testid={`event-row-${ev.id}`}>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-primary">{ev.title}</p>
                <p className="text-xs text-muted">
                  {new Date(ev.startsAt).toLocaleString()}
                  {ev.channelId ? ` · ${boot.channels.find((c) => c.id === ev.channelId)?.name ?? ""}` : ""} · {ev.interested.length} interested
                </p>
                {ev.description && <p className="text-xs text-muted">{ev.description}</p>}
              </div>
              <button
                type="button"
                className={on ? btnCls : btnAlt}
                onClick={async () => {
                  const res = await fetch(`/api/scheduled-events/${ev.id}`, { method: "POST" });
                  if (!res.ok) toast("Could not update interest");
                  await refresh();
                }}
              >
                {on ? "Going" : "Interested"}
              </button>
              {(ev.createdBy === boot.me || canEdit) && (
                <button
                  type="button"
                  className={btnDanger}
                  onClick={async () => {
                    const res = await fetch(`/api/scheduled-events/${ev.id}`, { method: "DELETE" });
                    if (!res.ok) toast("Could not delete the event");
                    await refresh();
                  }}
                >
                  Delete
                </button>
              )}
            </div>
          );
        })}
      </Card>
      <Card title="New event">
        {!canEdit && <p className="mb-2 text-xs text-muted">You need Manage Server to create events. You can still mark interest.</p>}
        <Field label="Title">
          <input value={title} onChange={(e) => setTitle(e.target.value)} disabled={!canEdit} data-testid="event-title" className={inputCls} placeholder="Game night" />
        </Field>
        <Field label="Description">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} disabled={!canEdit} rows={2} className={inputCls} placeholder="What is happening?" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Starts at">
            <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} disabled={!canEdit} data-testid="event-start" className={inputCls} />
          </Field>
          <Field label="Channel (optional)">
            <select value={channelId} onChange={(e) => setChannelId(e.target.value)} disabled={!canEdit} className={inputCls}>
              <option value="">No channel</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.type === "voice" ? "🔊" : "#"} {c.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <button type="button" onClick={() => void create()} disabled={!canEdit || busy} data-testid="event-create" className={btnCls}>
          {busy ? "Creating…" : "Create event"}
        </button>
      </Card>
    </>
  );
}


function ReportsCard({ guildId }: { guildId: string }) {
  const { boot, refresh, toast, canGuild } = useApp();
  const canMod = canGuild(guildId, "MODERATE_MEMBERS");
  const [reports, setReports] = useState<Report[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const res = await fetch(`/api/reports?guildId=${encodeURIComponent(guildId)}`);
      const d = (await res.json().catch(() => ({}))) as { reports?: Report[] };
      if (res.ok && d.reports) setReports(d.reports);
    } catch {
      /* keep last list */
    }
  };
  useEffect(() => {
    if (canMod) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guildId, canMod]);
  const act = async (id: string, action: string, minutes?: number) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/reports/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, minutes, note }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        toast(`Report ${action === "dismiss" ? "dismissed" : `handled: ${action}`}`);
        setNote("");
        await load();
        await refresh();
      } else toast(d.error ?? "Could not update the report");
    } finally {
      setBusy(false);
    }
  };
  const name = (id: string) => boot.members.find((m) => m.id === id)?.name ?? id;
  if (!canMod) return null;
  const open = reports.filter((r) => r.status === "open");
  const closed = reports.filter((r) => r.status !== "open");
  return (
    <Card title="Reports queue">
      <div data-testid="reports-queue">
        <label className="mb-2 block text-sm text-muted">
          Moderator note (optional, added to the warning and audit log)
          <input value={note} onChange={(e) => setNote(e.target.value)} className={`${inputCls}`} placeholder="Note for this action" aria-label="Moderator note" />
        </label>
        {open.length === 0 && <p className="text-sm text-muted">No open reports.</p>}
        {open.map((r) => (
          <div key={r.id} className="mb-2 rounded-lg border border-[var(--c-divider)] p-3" data-testid={`report-${r.id}`}>
            <p className="text-sm text-primary">
              <b>{name(r.reporterId)}</b> reported <b>{name(r.targetId)}</b> ({r.targetType}) · <span className="capitalize">{r.reason}</span>
            </p>
            {r.detail && <p className="mt-0.5 text-sm text-muted">"{r.detail}"</p>}
            {r.messageId && (
              <p className="mt-0.5 truncate text-xs text-muted">
                Message: {boot.channels.find((c) => c.id === r.channelId)?.guildId === guildId ? `#${boot.channels.find((c) => c.id === r.channelId)?.name ?? "?"}: ` : ""}
                {r.messageId}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" disabled={busy} onClick={() => void act(r.id, "warn")} className={btnAlt} data-action="warn">Warn</button>
              <button type="button" disabled={busy} onClick={() => void act(r.id, "timeout", 10)} className={btnAlt} data-action="timeout">Timeout 10m</button>
              <button type="button" disabled={busy} onClick={() => void act(r.id, "kick")} className={btnAlt} data-action="kick">Kick</button>
              <button type="button" disabled={busy} onClick={() => void act(r.id, "ban")} className="rounded-lg bg-danger px-3 py-1.5 text-sm font-medium text-white" data-action="ban">Ban</button>
              <button type="button" disabled={busy} onClick={() => void act(r.id, "dismiss")} className={btnAlt} data-action="dismiss">Dismiss</button>
            </div>
          </div>
        ))}
        {closed.length > 0 && <p className="mt-3 text-xs text-muted">{closed.length} closed report(s) in the audit log.</p>}
      </div>
    </Card>
  );
}

function ScreeningCard({ guildId }: { guildId: string }) {
  const { boot, refresh, toast } = useApp();
  const info = boot.screening?.[guildId];
  const [enabled, setEnabled] = useState(!!info?.enabled);
  const [rulesText, setRulesText] = useState((info?.rules ?? []).join("\n"));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const rules = rulesText.split("\n").map((r) => r.trim()).filter(Boolean);
      const res = await fetch(`/api/guilds/${guildId}/screening`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, rules }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        toast(enabled ? "Screening is on" : "Screening is off");
        await refresh();
      } else toast(d.error ?? "Could not save screening");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Screening rules">
      <div data-testid="screening-settings">
        <Toggle
          label="Require new members to accept the rules"
          hint="Current members stay accepted. New members see the rules and must press Accept before they can post."
          checked={enabled}
          onChange={setEnabled}
        />
        <Field label="Rules (one per line)">
          <textarea
            value={rulesText}
            onChange={(e) => setRulesText(e.target.value)}
            rows={6}
            className={`${inputCls}`}
            placeholder={"Be kind.\nNo spam.\nNo NSFW content."}
            aria-label="Screening rules"
            data-testid="screening-rules"
          />
        </Field>
        <button type="button" onClick={() => void save()} disabled={busy} className={btnCls} data-testid="screening-save">
          {enabled ? "Save and turn on" : "Save"}
        </button>
      </div>
    </Card>
  );
}


function pushKeyToBytes(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function PushCard() {
  const { toast } = useApp();
  const [supported, setSupported] = useState(false);
  const [secure, setSecure] = useState(true);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [endpoint, setEndpoint] = useState("");

  useEffect(() => {
    const ok = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setSupported(ok);
    if (typeof window === "undefined") return;
    setSecure(window.isSecureContext);
    if (!ok) return;
    setPermission(Notification.permission);
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        setSubscribed(!!sub);
        setEndpoint(sub?.endpoint ?? "");
      })
      .catch(() => {});
  }, []);

  const enable = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (!window.isSecureContext) {
        toast("Push needs HTTPS (or localhost). Open Nexus over https to turn it on.");
        return;
      }
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        toast("Notifications were not allowed in this browser");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready);
      const keyRes = await fetch("/api/push/key");
      const { publicKey } = (await keyRes.json()) as { publicKey?: string };
      if (!publicKey) {
        toast("Could not get the push key from the server");
        return;
      }
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKeyToBytes(publicKey) as unknown as BufferSource });
      }
      const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint, keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth } }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        setSubscribed(true);
        setEndpoint(sub.endpoint);
        toast("Push is on for this device");
      } else toast(data.error ?? "Could not save the push subscription");
    } catch {
      toast("Could not turn on push in this browser");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      const ep = sub?.endpoint ?? endpoint;
      if (sub) await sub.unsubscribe().catch(() => {});
      if (ep) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: ep }),
        }).catch(() => {});
      }
      setSubscribed(false);
      setEndpoint("");
      toast("Push is off for this device");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Push on this device (app closed)">
      <div data-testid="push-card">
        <p className="mb-2 text-sm text-muted">
          Get a notification for @mentions, replies and DMs when Nexus is closed. Uses your own server; no paid service.
        </p>
        {!supported && <p className="text-sm text-muted">This browser does not support web push. On iPhone, add Nexus to the Home Screen first.</p>}
        {supported && !secure && (
          <p className="text-sm text-muted">Push needs a secure connection (HTTPS). It works on localhost and on https addresses.</p>
        )}
        {supported && secure && (
          <>
            <p className="mb-2 text-sm text-primary" data-testid="push-status">
              {subscribed ? "On for this device. You will get push while Nexus is closed." : permission === "denied" ? "Blocked in the browser settings for this site." : "Off."}
            </p>
            {subscribed ? (
              <button type="button" onClick={() => void disable()} disabled={busy} className={btnAlt} data-testid="push-disable">
                Turn off push
              </button>
            ) : (
              <button type="button" onClick={() => void enable()} disabled={busy || permission === "denied"} className={btnCls} data-testid="push-enable">
                Turn on push
              </button>
            )}
          </>
        )}
      </div>
    </Card>
  );
}


function InstallCard() {
  const [standalone, setStandalone] = useState(false);
  const [canInstall, setCanInstall] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent;
    setIsAndroid(/Android/i.test(ua));
    setIsIos(/iPhone|iPad|iPod/i.test(ua));
    const check = () => {
      const media = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
      setStandalone(media);
      setCanInstall(!!window.__nexusInstallPrompt);
    };
    check();
    window.addEventListener("nexus-install-change", check);
    window.addEventListener("appinstalled", check);
    return () => {
      window.removeEventListener("nexus-install-change", check);
      window.removeEventListener("appinstalled", check);
    };
  }, []);

  const install = async () => {
    const prompt = window.__nexusInstallPrompt;
    if (!prompt) return;
    await prompt.prompt();
    const choice = await prompt.userChoice.catch(() => ({ outcome: "dismissed" }));
    window.__nexusInstallPrompt = null;
    if (choice.outcome === "accepted") {
      setDone(true);
      setStandalone(true);
    }
    setCanInstall(false);
  };

  return (
    <Card title="Phone app (install Nexus)">
      <div data-testid="install-card" className="space-y-2 text-sm text-muted">
        <p>
          Nexus is an installable web app (PWA). It opens full screen from your home screen, keeps you signed in, and gets push
          notifications when it is closed. No app store account is needed.
        </p>
        {standalone ? (
          <p className="text-primary" data-testid="install-status">Nexus is installed and running as an app on this device.</p>
        ) : (
          <>
            {canInstall && (
              <button type="button" onClick={() => void install()} className={btnCls} data-testid="install-app">
                Install app
              </button>
            )}
            {done && <p className="text-primary">Installed. Open Nexus from your home screen.</p>}
            <div className="space-y-1">
              <p className="font-semibold text-primary">Samsung phone (Chrome or Samsung Internet)</p>
              <ol className="list-decimal space-y-0.5 pl-5">
                <li>Open the Nexus address in Chrome (or Samsung Internet).</li>
                <li>Tap the menu: ⋮ in Chrome, or ☰ in Samsung Internet.</li>
                <li>Tap <b>Add to Home screen</b> (Chrome may say <b>Install app</b>) → <b>Install</b> / <b>Add</b>.</li>
                <li>Open Nexus from the home screen icon. It has no address bar.</li>
                <li>For notifications: open Settings → Notifications in the app → Turn on push, and allow notifications.</li>
              </ol>
            </div>
            {(isAndroid || isIos) && !canInstall && (
              <p>
                {isIos
                  ? "iPhone: open the Share menu and tap Add to Home Screen."
                  : "If the install button does not show, use the browser menu steps above."}
              </p>
            )}
          </>
        )}
      </div>
    </Card>
  );
}


function RaidCard({ guildId }: { guildId: string }) {
  const { boot, refresh, toast } = useApp();
  const guild = boot.guilds.find((g) => g.id === guildId);
  const cur = guild?.raid ?? { holdJoins: false, minAccountAgeDays: 0, inviteJoinLimit: 0, inviteJoinWindowMinutes: 10 };
  const [hold, setHold] = useState(cur.holdJoins);
  const [age, setAge] = useState(String(cur.minAccountAgeDays));
  const [limit, setLimit] = useState(String(cur.inviteJoinLimit));
  const [win, setWin] = useState(String(cur.inviteJoinWindowMinutes));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const r = boot.guilds.find((g) => g.id === guildId)?.raid;
    setHold(r?.holdJoins ?? false);
    setAge(String(r?.minAccountAgeDays ?? 0));
    setLimit(String(r?.inviteJoinLimit ?? 0));
    setWin(String(r?.inviteJoinWindowMinutes ?? 10));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guildId]);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/guilds/${guildId}/raid`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          holdJoins: hold,
          minAccountAgeDays: Number(age || 0),
          inviteJoinLimit: Number(limit || 0),
          inviteJoinWindowMinutes: Number(win || 10),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        toast(hold ? "Raid protection saved. New joins are on hold." : "Raid protection saved");
        await refresh();
      } else toast(data.error ?? "Could not save raid protection");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="raid-settings">
      <Card title="Join protection">
        <Toggle
          label="Hold new joins (raid mode)"
          hint="Pause all new joins to this server while a raid is going on. Invites stop working until you turn this off."
          checked={hold}
          onChange={setHold}
        />
        {hold && (
          <p className="mb-2 rounded bg-danger-soft px-2 py-1 text-xs" role="status">
            Raid mode is ON. Nobody new can join this server right now.
          </p>
        )}
        <Field label="Minimum account age (days, 0 = off)">
          <input
            type="number"
            min={0}
            max={365}
            value={age}
            data-testid="raid-min-age"
            onChange={(e) => setAge(e.target.value)}
            className={`${inputCls} w-28`}
          />
        </Field>
        <p className="mb-3 text-xs text-muted">New accounts younger than this many days cannot join. 7 is a good value during a raid. 0 turns it off.</p>
        <Field label="Join limit per invite (0 = off)">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={0}
              max={10000}
              value={limit}
              aria-label="Joins per invite"
              data-testid="raid-invite-limit"
              onChange={(e) => setLimit(e.target.value)}
              className={`${inputCls} w-24`}
            />
            <span className="text-sm text-muted">joins per</span>
            <input
              type="number"
              min={1}
              max={1440}
              value={win}
              aria-label="Window in minutes"
              data-testid="raid-invite-window"
              onChange={(e) => setWin(e.target.value)}
              className={`${inputCls} w-24`}
            />
            <span className="text-sm text-muted">minutes, per invite link</span>
          </div>
        </Field>
        <p className="mb-3 text-xs text-muted">When one invite link is used too often (for example a leaked link during a raid), new joins through it are blocked until the window passes.</p>
        <button type="button" onClick={() => void save()} disabled={busy} className={btnCls} data-testid="raid-save">
          Save raid protection
        </button>
        <p className="mt-2 text-xs text-muted">Every change, and every blocked join, goes to the Audit Log.</p>
      </Card>
    </div>
  );
}


function AnnouncementFollowersCard({ channelId }: { channelId: string }) {
  const { toast, refresh } = useApp();
  const [followers, setFollowers] = useState<Array<{ id: string; targetChannelId: string; targetChannelName: string; targetGuildName: string }>>([]);
  const [loaded, setLoaded] = useState(false);

  const load = async () => {
    const res = await fetch(`/api/channels/${channelId}/follow`);
    const data = (await res.json().catch(() => ({}))) as { following?: Array<{ id: string; targetChannelId: string; targetChannelName: string; targetGuildName: string }> };
    if (res.ok) setFollowers(data.following ?? []);
    setLoaded(true);
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId]);

  return (
    <Card title="Who follows this announcement channel">
      <div data-testid="announcement-followers-card">
        <p className="mb-2 text-sm text-muted">
          Other servers can follow this channel. Messages you publish reach the channels listed here.
        </p>
        {loaded && followers.length === 0 && <p className="text-sm text-muted">No server follows this channel yet.</p>}
        {followers.map((f) => (
          <div key={f.id} className="flex items-center gap-2 border-b border-[var(--c-divider)] py-1.5 text-sm last:border-b-0">
            <span className="min-w-0 flex-1 truncate text-primary">
              {f.targetGuildName} → #{f.targetChannelName}
            </span>
            <button
              type="button"
              className="text-xs text-danger"
              onClick={async () => {
                const res = await fetch(`/api/channels/${f.targetChannelId}/follow?sourceChannelId=${encodeURIComponent(channelId)}`, { method: "DELETE" });
                const data = (await res.json().catch(() => ({}))) as { error?: string };
                if (res.ok) {
                  toast("Stopped following");
                  await load();
                  await refresh();
                } else toast(data.error ?? "Could not stop following");
              }}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    </Card>
  );
}

function AnnouncementFollowCard({ channelId }: { channelId: string }) {
  const { toast, refresh } = useApp();
  const [available, setAvailable] = useState<Array<{ id: string; name: string; guildName: string; guildId: string }>>([]);
  const [followers, setFollowers] = useState<Array<{ id: string; sourceChannelId: string; sourceChannelName: string; sourceGuildName: string }>>([]);
  const [pick, setPick] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = async () => {
    const res = await fetch(`/api/channels/${channelId}/follow`);
    const data = (await res.json().catch(() => ({}))) as {
      available?: Array<{ id: string; name: string; guildName: string; guildId: string }>;
      followers?: Array<{ id: string; sourceChannelId: string; sourceChannelName: string; sourceGuildName: string }>;
    };
    if (res.ok) {
      setAvailable(data.available ?? []);
      setFollowers(data.followers ?? []);
    }
    setLoaded(true);
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId]);

  return (
    <Card title="Following announcement channels">
      <div data-testid="announcement-follow-card">
        <p className="mb-2 text-sm text-muted">
          Follow an announcement channel from another server. Its published messages show up here, marked "Announcement from".
        </p>
        {loaded && followers.length === 0 && <p className="mb-2 text-sm text-muted">This channel does not follow anything yet.</p>}
        {followers.map((f) => (
          <div key={f.id} className="flex items-center gap-2 border-b border-[var(--c-divider)] py-1.5 text-sm">
            <span className="min-w-0 flex-1 truncate text-primary">
              {f.sourceGuildName} / #{f.sourceChannelName}
            </span>
            <button
              type="button"
              className="text-xs text-danger"
              onClick={async () => {
                const res = await fetch(`/api/channels/${channelId}/follow?sourceChannelId=${encodeURIComponent(f.sourceChannelId)}`, { method: "DELETE" });
                const data = (await res.json().catch(() => ({}))) as { error?: string };
                if (res.ok) {
                  toast("Unfollowed");
                  await load();
                  await refresh();
                } else toast(data.error ?? "Could not unfollow");
              }}
            >
              Unfollow
            </button>
          </div>
        ))}
        {available.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Announcement channel to follow" className={`${inputCls} min-w-0 flex-1`} data-testid="announcement-follow-pick">
              <option value="">Pick a channel from another server…</option>
              {available.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.guildName} / #{a.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!pick}
              data-testid="announcement-follow-button"
              className={`${btnCls} disabled:opacity-40`}
              onClick={async () => {
                const res = await fetch(`/api/channels/${channelId}/follow`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ sourceChannelId: pick }),
                });
                const data = (await res.json().catch(() => ({}))) as { error?: string };
                if (res.ok) {
                  toast("Following");
                  setPick("");
                  await load();
                  await refresh();
                } else toast(data.error ?? "Could not follow");
              }}
            >
              Follow
            </button>
          </div>
        )}
        {loaded && available.length === 0 && followers.length === 0 && (
          <p className="text-xs text-muted">No announcement channels from other servers are available yet.</p>
        )}
      </div>
    </Card>
  );
}
