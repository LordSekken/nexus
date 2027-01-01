import io

def patch(path, pairs, count=1):
    s = io.open(path, encoding='utf8', newline='').read()
    crlf = '\r\n' in s
    for a, b in pairs:
        if crlf:
            a2 = a.replace('\r\n', '\n').replace('\n', '\r\n')
            b2 = b.replace('\r\n', '\n').replace('\n', '\r\n')
        else:
            a2, b2 = a, b
        if a2 not in s:
            raise SystemExit(f'MISSING in {path}: {a[:100]!r}')
        s = s.replace(a2, b2, count)
    io.open(path, 'w', encoding='utf8', newline='').write(s)
    print('patched', path)

# AppContext: modal kind discover
patch('components/AppContext.tsx', [
 ('''  | { kind: "create-group-dm" }''', '''  | { kind: "create-group-dm" }
  | { kind: "discover" }'''),
])

# Modals: DiscoverModal
patch('components/Modals.tsx', [
 ('''import Avatar, { presenceOf, presenceLabel } from "./Avatar";''', '''import Avatar, { presenceOf, presenceLabel } from "./Avatar";
import DiscoverModal from "./DiscoverModal";'''),
 ('''    case "create-group-dm":
      return <CreateGroupDmModal onClose={onClose} />;''', '''    case "create-group-dm":
      return <CreateGroupDmModal onClose={onClose} />;
    case "discover":
      return <DiscoverModal onClose={onClose} />;'''),
 # invite: copy landing link and show /invite/code
 ('''            await navigator.clipboard?.writeText(data.invite.code).catch(() => {});
            toast(`Invite code /${data.invite.code} created and copied`);''', '''            const link = `${window.location.origin}/invite/${data.invite.code}`;
            await navigator.clipboard?.writeText(link).catch(() => {});
            toast(`Invite link /invite/${data.invite.code} created and copied`);'''),
 ('''            <code className="rounded bg-input px-1.5 py-0.5 text-accent">/{inv.code}</code>''', '''            <a
              href={`/invite/${inv.code}`}
              target="_blank"
              rel="noreferrer"
              title="Open the invite landing page"
              className="rounded bg-input px-1.5 py-0.5 text-accent hover:underline"
            >
              /invite/{inv.code}
            </a>'''),
 ('''                  void navigator.clipboard?.writeText(inv.code).catch(() => {});
                  toast("Invite code copied");''', '''                  void navigator.clipboard?.writeText(`${window.location.origin}/invite/${inv.code}`).catch(() => {});
                  toast("Invite link copied");'''),
])

# AppShell: notifications + sounds + title badge + discover entry in phone drawer
patch('components/AppShell.tsx', [
 ('''import { useVoice } from "./useVoice";
import type { Bootstrap, Channel, MessageView, UserSettings } from "@/lib/types";''', '''import { useVoice } from "./useVoice";
import { playPing, showDesktopNotification, updateUnreadTitle } from "./notify";
import type { Bootstrap, Channel, MessageView, Notification as NexusNotification, UserSettings } from "@/lib/types";'''),
 ('''  es.addEventListener("nexus", (e) => {
      let ev: { type?: string; channelId?: string | null };
      try {
        ev = JSON.parse((e as MessageEvent).data);
      } catch {
        return;
      }
      if (!ev || typeof ev.type !== "string") return;
      if (ev.type.startsWith("message.") || ev.type === "typing") {''', '''  es.addEventListener("nexus", (e) => {
      let ev: { type?: string; channelId?: string | null; data?: unknown };
      try {
        ev = JSON.parse((e as MessageEvent).data);
      } catch {
        return;
      }
      if (!ev || typeof ev.type !== "string") return;
      if (ev.type === "notification") {
        const n = ev.data as NexusNotification | undefined;
        if (n && typeof n.kind === "string") {
          const ns = bootRef.current.settings.notifications;
          if (n.kind === "dm") {
            if (ns.dmSounds) playPing("dm");
          } else if (ns.messageSounds) {
            if (!ns.mentionsOnly || n.kind === "mention" || n.kind === "reply") playPing(n.kind);
          }
          if (ns.desktop) showDesktopNotification(n);
        }
        queueRefresh();
        return;
      }
      if (ev.type.startsWith("message.") || ev.type === "typing") {'''),
 ('''  // Keyboard shortcuts + custom events''', '''  // Unread badge in the tab title (Notifications → Unread badge).
  const unreadTotal = useMemo(
    () => Object.values(boot.unreadByChannel ?? {}).reduce((a, b) => a + b, 0),
    [boot.unreadByChannel],
  );
  useEffect(() => {
    updateUnreadTitle(unreadTotal, boot.settings.notifications.unreadBadge);
  }, [unreadTotal, boot.settings.notifications.unreadBadge]);

  // Keyboard shortcuts + custom events'''),
 ('''                  <button type="button" onClick={() => { setServerDrawer(false); setModal({ kind: "create-server" }); }} className="mt-2 rounded bg-input px-2 py-2 text-sm text-[var(--c-online)]">
                    + Add a Server
                  </button>''', '''                  <button type="button" onClick={() => { setServerDrawer(false); setModal({ kind: "create-server" }); }} className="mt-2 rounded bg-input px-2 py-2 text-sm text-[var(--c-online)]">
                    + Add a Server
                  </button>
                  <button
                    type="button"
                    data-testid="drawer-discover"
                    onClick={() => { setServerDrawer(false); setModal({ kind: "discover" }); }}
                    className="mt-1 rounded bg-input px-2 py-2 text-sm text-primary"
                  >
                    Explore Public Servers
                  </button>'''),
])

# ServerRail: Explore servers button
patch('components/ServerRail.tsx', [
 ('''import { Compass, Plus } from "@/components/icons";''', '''import { Compass, Plus, Search } from "@/components/icons";'''),
 ('''          <Plus size={22} />
        </button>''', '''          <Plus size={22} />
        </button>
        <button
          type="button"
          onClick={() => openModal({ kind: "discover" })}
          aria-label="Explore public servers"
          title="Explore public servers"
          data-testid="open-discover"
          className="flex h-12 w-12 items-center justify-center rounded-2xl text-primary transition-all hover:rounded-xl hover-selected ring-accent"
          style={{ background: "var(--c-side)" }}
        >
          <Search size={20} />
        </button>'''),
])

# MembersPanel: timeout menu + badge
patch('components/MembersPanel.tsx', [
 ('''    if (items.length > 1) openMenu({ x, y, items });''', '''    if (canGuild(guildId, "MODERATE_MEMBERS") && m.id !== boot.me) {
      const active = boot.timeouts.find(
        (t) => t.guildId === guildId && t.memberId === m.id && new Date(t.until).getTime() > Date.now(),
      );
      if (active) {
        items.push({
          label: "Remove timeout",
          onClick: async () => {
            const res = await fetch(`/api/guilds/${guildId}/timeouts?memberId=${encodeURIComponent(m.id)}`, {
              method: "DELETE",
            });
            toast(res.ok ? `Timeout removed from ${m.name}` : "Could not remove the timeout");
            await refresh();
          },
        });
      } else {
        items.push({
          label: "Timeout…",
          onClick: async () => {
            const answer = window.prompt(`Timeout ${m.name}. Minutes (1–40320) and optional reason:`, "10 ");
            if (answer === null) return;
            const parts = answer.trim().split(/\\s+/);
            const minutes = Number(parts[0]);
            const reason = parts.slice(1).join(" ");
            const res = await fetch(`/api/guilds/${guildId}/timeouts`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ memberId: m.id, minutes, reason }),
            });
            const data = (await res.json().catch(() => ({}))) as { error?: string };
            toast(res.ok ? `${m.name} is timed out for ${minutes} min` : data.error ?? "Could not time out that member");
            await refresh();
          },
        });
      }
    }
    if (items.length > 1) openMenu({ x, y, items });'''),
 ('''            const p = presenceOf(m);
            const role = roleFor(m);''', '''            const p = presenceOf(m);
            const role = roleFor(m);
            const timedOut =
              isGuild && boot.timeouts.some((t) => t.guildId === guildId && t.memberId === m.id && new Date(t.until).getTime() > Date.now());'''),
 ('''                    {m.bot && (
                      <span className="rounded bg-accent px-1 text-[10px] font-semibold leading-4 text-white">BOT</span>
                    )}''', '''                    {m.bot && (
                      <span className="rounded bg-accent px-1 text-[10px] font-semibold leading-4 text-white">BOT</span>
                    )}
                    {timedOut && (
                      <span
                        title="Timed out"
                        className="rounded bg-[var(--c-dnd)] px-1 text-[10px] font-semibold leading-4 text-white"
                      >
                        TIMEOUT
                      </span>
                    )}'''),
])

# SettingsRoot: imports, notifications card, moderation UI, profile discovery fields
patch('components/SettingsRoot.tsx', [
 ('''import type { AuditEntry, Ban, Invite, Presence } from "@/lib/types";''', '''import type { AuditEntry, AutoModConfig, Ban, Invite, Presence } from "@/lib/types";
import { notificationPermission, playPing, requestNotificationPermission, type NotifyPermission } from "./notify";'''),
 ('''          <Toggle label="Unread badge" checked={n.unreadBadge} onChange={(v) => void saveSettings({ notifications: { ...n, unreadBadge: v } })} />
        </Card>
      </div>
    );
  }''', '''          <Toggle label="Unread badge" checked={n.unreadBadge} onChange={(v) => void saveSettings({ notifications: { ...n, unreadBadge: v } })} />
        </Card>
        <BrowserNotificationCard />
      </div>
    );
  }'''),
 ('''        <p className="text-xs text-muted">Auto-mod (blocked words, spam filters) and timeouts are listed as missing in docs/discord-feature-workflow.md.</p>
      </div>
    );
  }''', '''        <AutoModCard guildId={guildId} />
        <TimeoutsCard guildId={guildId} />
      </div>
    );
  }'''),
 ('''          <Field label="Banner colour">
            <input type="color" value={form.color ?? guild.color} onChange={(e) => setForm({ ...form, color: e.target.value })} className="mt-1 h-9 w-24 rounded bg-input" />
          </Field>''', '''          <Field label="Banner colour">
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
          </Field>'''),
 ('''                body: JSON.stringify({ description: form.description ?? guild.description, color: form.color ?? guild.color }),''', '''                body: JSON.stringify({
                  description: form.description ?? guild.description,
                  color: form.color ?? guild.color,
                  discoverable: (form.discoverable ?? (guild.discoverable ? "1" : "")) === "1",
                  tags: (form.tags ?? (guild.tags ?? []).join(", "))
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean),
                }),'''),
 ('''                if (res.ok) {
                toast("Server profile saved");''', '''                if (res.ok) {
                toast("Server profile saved");'''),
])

# Append new module-level components to SettingsRoot
s = io.open('components/SettingsRoot.tsx', encoding='utf8', newline='').read()
s += '''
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
  const [words, setWords] = useState(cfg.blockedWords.join("\\n"));
  const [inviteLinks, setInviteLinks] = useState(cfg.inviteLinks);
  const [mentionLimit, setMentionLimit] = useState(String(cfg.mentionLimit));
  const [spamLimit, setSpamLimit] = useState(String(cfg.spamLimit));
  const [spamWindowSec, setSpamWindowSec] = useState(String(cfg.spamWindowSec));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setEnabled(cfg.enabled);
    setWords(cfg.blockedWords.join("\\n"));
    setInviteLinks(cfg.inviteLinks);
    setMentionLimit(String(cfg.mentionLimit));
    setSpamLimit(String(cfg.spamLimit));
    setSpamWindowSec(String(cfg.spamWindowSec));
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
          blockedWords: words.split(/[\\n,]/),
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
          placeholder={"badword\\nscam link"}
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
        Timeout a member from the member list (right-click → Timeout…). Timed-out members cannot send messages or react.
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
'''
io.open('components/SettingsRoot.tsx', 'w', encoding='utf8', newline='').write(s)
print('appended SettingsRoot')
