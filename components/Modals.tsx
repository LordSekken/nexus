"use client";

import { useEffect, useState } from "react";
import MemberPermissionsPanel from "@/components/settings/MemberPermissionsPanel";
import { X } from "@/components/icons";
import { useApp, type ModalState } from "./AppContext";
import Avatar, { presenceOf, presenceLabel } from "./Avatar";
import DiscoverModal from "./DiscoverModal";

type Props = {
  modal: ModalState;
  onClose: () => void;
};

function Shell({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 max-md:items-end" onClick={onClose}>
      <div
        className="flex max-h-[86vh] w-[min(460px,94vw)] flex-col overflow-hidden rounded-xl surface-float shadow-2xl animate-pop max-md:w-full max-md:rounded-b-none max-md:rounded-t-2xl"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center border-b border-[var(--c-divider)] px-4 py-3 pt-safe">
          <h2 className="flex-1 text-base font-semibold text-header">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close dialog" className="rounded p-1 text-muted hover:text-primary">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto p-4 scroll-thin">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-[var(--c-divider)] px-4 py-3 pb-safe">{footer}</div>}
      </div>
    </div>
  );
}

export default function ModalHost({ modal, onClose }: Props) {
  if (!modal) return null;
  switch (modal.kind) {
    case "create-server":
      return <CreateServerModal onClose={onClose} />;
    case "create-channel":
      return <CreateChannelModal guildId={modal.guildId} categoryId={modal.categoryId ?? null} onClose={onClose} />;
    case "create-category":
      return <CreateCategoryModal guildId={modal.guildId} onClose={onClose} />;
    case "invite":
      return <InviteModal guildId={modal.guildId} channelId={modal.channelId} onClose={onClose} />;
    case "profile":
      return <ProfileModal memberId={modal.memberId} guildId={modal.guildId} onClose={onClose} />;
    case "create-group-dm":
      return <CreateGroupDmModal onClose={onClose} />;
    case "discover":
      return <DiscoverModal onClose={onClose} />;
    default:
      return null;
  }
}

function CreateServerModal({ onClose }: { onClose: () => void }) {
  const { refresh, selectGuild, toast } = useApp();
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("");
  const [color, setColor] = useState("#5865f2");
  const [template, setTemplate] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Shell
      title="Create a Server"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="rounded px-3 py-2 text-sm text-primary hover:underline">
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !name.trim()}
            onClick={async () => {
              setBusy(true);
              const res = await fetch("/api/guilds", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: name.trim(), icon: icon.trim() || undefined, color, template: template || undefined }),
              });
              const data = (await res.json().catch(() => ({}))) as { guild?: { id: string }; error?: string };
              setBusy(false);
              if (res.ok && data.guild) {
                await refresh();
                selectGuild(data.guild.id);
                toast("Server created");
                onClose();
              } else {
                toast(data.error ?? "Could not create server");
              }
            }}
            className="rounded bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            Create
          </button>
        </>
      }
    >
      <label className="block text-xs font-semibold uppercase tracking-wide text-muted">
        Server name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="My Server" className="mt-1 w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent" autoFocus />
      </label>
      <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-muted">
        Template
        <select
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          data-testid="server-template"
          className="mt-1 w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent"
        >
          <option value="">Blank (one #general channel)</option>
          <option value="gaming">Gaming — clips, find-a-game, Lounge + Game Night voice</option>
          <option value="friends">Friends — off-topic, plans, Lounge voice</option>
          <option value="study">Study group — resources, questions, Study Room voice</option>
          <option value="community">Community — announcements, introductions, 2 voice channels</option>
        </select>
      </label>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="block text-xs font-semibold uppercase tracking-wide text-muted">
          Icon (1-2 letters)
          <input value={icon} maxLength={2} onChange={(e) => setIcon(e.target.value)} placeholder={name.slice(0, 1).toUpperCase() || "S"} className="mt-1 w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent" />
        </label>
        <label className="block text-xs font-semibold uppercase tracking-wide text-muted">
          Colour
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="mt-1 h-9 w-full rounded bg-input px-1" />
        </label>
      </div>
    </Shell>
  );
}

function CreateChannelModal({ guildId, categoryId, onClose }: { guildId: string; categoryId: string | null; onClose: () => void }) {
  const { boot, refresh, selectChannel, toast } = useApp();
  const categories = boot.categories.filter((c) => c.guildId === guildId);
  const [name, setName] = useState("");
  const [type, setType] = useState<"text" | "voice" | "announcement" | "forum" | "stage">("text");
  const [cat, setCat] = useState<string>(categoryId ?? "");
  const [topic, setTopic] = useState("");
  return (
    <Shell
      title="Create Channel"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="rounded px-3 py-2 text-sm text-primary hover:underline">
            Cancel
          </button>
          <button
            type="button"
            disabled={!name.trim()}
            onClick={async () => {
              const res = await fetch("/api/channels", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ guildId, name: name.trim(), type, categoryId: cat || null, topic }),
              });
              const data = (await res.json().catch(() => ({}))) as { channel?: { id: string; type: string }; error?: string };
              if (res.ok && data.channel) {
                await refresh();
                if (data.channel.type !== "voice") selectChannel(data.channel.id);
                toast("Channel created");
                onClose();
              } else toast(data.error ?? "Could not create channel");
            }}
            className="rounded bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            Create Channel
          </button>
        </>
      }
    >
      <label className="block text-xs font-semibold uppercase tracking-wide text-muted">
        Channel name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="new-channel" className="mt-1 w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent" autoFocus />
      </label>
      <fieldset className="mt-4">
        <legend className="text-xs font-semibold uppercase tracking-wide text-muted">Channel type</legend>
        {(
          [
            ["text", "Text", "Send messages, images and links"],
            ["voice", "Voice", "Hang out with voice (placeholder screen)"],
            ["forum", "Forum", "Posts with tags and sorting; each post has its own replies"],
            ["announcement", "Announcement", "Read-only updates the server can follow and crosspost"],
            ["stage", "Stage", "One or a few speakers on stage, everyone else listens and can raise a hand"],
          ] as const
        ).map(([id, label, desc]) => (
          <label key={id} className="mt-1 flex cursor-pointer items-start gap-2 rounded px-1 py-1.5 hover-row">
            <input type="radio" name="channel-type" checked={type === id} onChange={() => setType(id)} className="mt-1" />
            <span>
              <span className="block text-sm font-medium text-primary">{label}</span>
              <span className="text-xs text-muted">{desc}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-muted">
        Category
        <select value={cat} onChange={(e) => setCat(e.target.value)} className="mt-1 w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent">
          <option value="">No category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {type !== "voice" && (
        <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-muted">
          Topic
          <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="What is this channel about?" className="mt-1 w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent" />
        </label>
      )}
    </Shell>
  );
}

function CreateCategoryModal({ guildId, onClose }: { guildId: string; onClose: () => void }) {
  const { refresh, toast } = useApp();
  const [name, setName] = useState("");
  return (
    <Shell
      title="Create Category"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="rounded px-3 py-2 text-sm text-primary hover:underline">
            Cancel
          </button>
          <button
            type="button"
            disabled={!name.trim()}
            onClick={async () => {
              const res = await fetch("/api/categories", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ guildId, name: name.trim() }),
              });
              if (res.ok) {
                await refresh();
                toast("Category created");
                onClose();
              } else toast("Could not create category");
            }}
            className="rounded bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            Create Category
          </button>
        </>
      }
    >
      <label className="block text-xs font-semibold uppercase tracking-wide text-muted">
        Category name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New Category" className="mt-1 w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent" autoFocus />
      </label>
    </Shell>
  );
}

function InviteModal({ guildId, channelId, onClose }: { guildId: string; channelId?: string; onClose: () => void }) {
  const { boot, refresh, toast } = useApp();
  const guild = boot.guilds.find((g) => g.id === guildId);
  const channels = boot.channels.filter((c) => c.guildId === guildId && c.type !== "thread" && c.type !== "voice" && (boot.channelPermissions[c.id] ?? []).includes("VIEW_CHANNEL"));
  const [ch, setCh] = useState(channelId && channels.some((c) => c.id === channelId) ? channelId : channels[0]?.id ?? "");
  const [maxUses, setMaxUses] = useState(0);
  const [hours, setHours] = useState(24);
  const invites = boot.invites.filter((i) => i.guildId === guildId);
  return (
    <Shell title={`Invite people to ${guild?.name ?? "server"}`} onClose={onClose}>
      <label className="block text-xs font-semibold uppercase tracking-wide text-muted">
        Channel
        <select value={ch} onChange={(e) => setCh(e.target.value)} className="mt-1 w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent">
          {channels.map((c) => (
            <option key={c.id} value={c.id}>
              #{c.name}
            </option>
          ))}
        </select>
      </label>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="block text-xs font-semibold uppercase tracking-wide text-muted">
          Max uses (0 = unlimited)
          <input type="number" min={0} value={maxUses} onChange={(e) => setMaxUses(Math.max(0, Number(e.target.value) || 0))} className="mt-1 w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent" />
        </label>
        <label className="block text-xs font-semibold uppercase tracking-wide text-muted">
          Expires in hours (0 = never)
          <input type="number" min={0} value={hours} onChange={(e) => setHours(Math.max(0, Number(e.target.value) || 0))} className="mt-1 w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent" />
        </label>
      </div>
      <button
        type="button"
        disabled={!ch}
        onClick={async () => {
          const res = await fetch(`/api/guilds/${guildId}/invites`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ channelId: ch, maxUses, expiresInHours: hours }),
          });
          const data = (await res.json().catch(() => ({}))) as { invite?: { code: string }; error?: string };
          if (res.ok && data.invite) {
            const link = `${window.location.origin}/invite/${data.invite.code}`;
            await navigator.clipboard?.writeText(link).catch(() => {});
            toast(`Invite link /invite/${data.invite.code} created and copied`);
            await refresh();
          } else toast(data.error ?? "Could not create invite");
        }}
        className="mt-4 w-full rounded bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
      >
        Generate Invite Code
      </button>

      <div className="mt-5">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Existing invites</p>
        {invites.length === 0 && <p className="text-sm text-muted">No active invites.</p>}
        {invites.map((inv) => (
          <div key={inv.code} className="flex items-center gap-2 rounded px-1 py-1.5 text-sm hover-row">
            <a
              href={`/invite/${inv.code}`}
              target="_blank"
              rel="noreferrer"
              title="Open the invite landing page"
              className="rounded bg-input px-1.5 py-0.5 text-accent hover:underline"
            >
              /invite/{inv.code}
            </a>
            <span className="text-xs text-muted">
              {inv.uses} uses{inv.maxUses ? ` / ${inv.maxUses}` : ""}
            </span>
            <span className="ml-auto flex gap-1">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(`${window.location.origin}/invite/${inv.code}`).catch(() => {});
                  toast("Invite link copied");
                }}
                className="rounded bg-input px-2 py-1 text-xs text-primary"
              >
                Copy
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch(`/api/invites/${inv.code}?guildId=${guildId}`, { method: "DELETE" });
                  if (!res.ok) toast("You cannot delete this invite");
                  await refresh();
                }}
                className="rounded bg-input px-2 py-1 text-xs text-danger"
              >
                Delete
              </button>
            </span>
          </div>
        ))}
      </div>
    </Shell>
  );
}

function ProfileModal({ memberId, guildId, onClose }: { memberId: string; guildId?: string | null; onClose: () => void }) {
  const { boot, refresh, selectChannel, openSettings, toast } = useApp();
  const member = boot.members.find((m) => m.id === memberId);
  const [isFriend, setIsFriend] = useState(false);
  const [note, setNote] = useState("");
  const [bans, setBans] = useState<Array<{ memberId: string; reason: string; by: string; ts: string }>>([]);
  useEffect(() => {
    if (memberId === boot.me) window.dispatchEvent(new Event("nexus:open-friends"));
  }, [memberId, boot.me]);
  useEffect(() => {
    try {
      setNote(localStorage.getItem(`nexus-note-${memberId}`) ?? "");
    } catch {
      setNote("");
    }
  }, [memberId]);
  useEffect(() => {
    const gid = guildId && guildId !== boot.me ? guildId : null;
    if (!gid || !(boot.guildPermissions[gid] ?? []).includes("BAN_MEMBERS")) {
      setBans([]);
      return;
    }
    let alive = true;
    fetch(`/api/guilds/${gid}/bans`)
      .then((r) => (r.ok ? r.json() : { bans: [] }))
      .then((d: { bans?: Array<{ memberId: string; reason: string; by: string; ts: string }> }) => {
        if (alive) setBans(d.bans ?? []);
      })
      .catch(() => {
        if (alive) setBans([]);
      });
    return () => {
      alive = false;
    };
  }, [guildId, boot.me, boot.guildPermissions]);

  if (!member) return null;
  const guild = guildId && guildId !== boot.me ? guildId : null;
  const roles = guild ? boot.roles.filter((r) => r.guildId === guild && r.memberIds.includes(member.id) && r.id !== guild) : [];
  const canAssign = guild ? (boot.guildPermissions[guild] ?? []).includes("MANAGE_ROLES") : false;
  const canKick = guild ? (boot.guildPermissions[guild] ?? []).includes("KICK_MEMBERS") : false;
  const canBan = guild ? (boot.guildPermissions[guild] ?? []).includes("BAN_MEMBERS") : false;
  const presence = presenceOf(member);

  async function startDm() {
    const res = await fetch("/api/dm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: member!.id }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { channel: { id: string } };
    await refresh();
    selectChannel(data.channel.id);
    onClose();
  }

  async function toggleRole(roleId: string, add: boolean) {
    const res = await fetch(`/api/guilds/${guildId}/roles/${roleId}/members`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: member!.id, add }),
    });
    if (!res.ok) toast("Could not update roles");
    await refresh();
  }

  return (
    <Shell title="Profile" onClose={onClose}>
      <div className="rounded-lg p-3" style={{ background: member.color }}>
        <div className="flex items-end gap-3">
          <Avatar name={member.name} color={member.color} size={64} presence={presence} showPresence ringColor={member.color} />
          <div className="pb-1">
            <p className="text-lg font-bold text-white drop-shadow">{member.name}</p>
            <p className="text-xs text-white/85">{member.status || presenceLabel(presence)}</p>
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {member.id !== boot.me && (
          <>
            <button type="button" onClick={() => void startDm()} className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white">
              Message
            </button>
            {!isFriend && member.id !== boot.me && (
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch("/api/friends", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ toId: member.id }),
                  });
                  if (res.ok) {
                    setIsFriend(true);
                    toast("Friend request sent");
                    await refresh();
                  }
                }}
                className="rounded bg-input px-3 py-1.5 text-sm text-primary"
              >
                Add Friend
              </button>
            )}
            {member.id === boot.me && (
              <button type="button" onClick={() => { onClose(); openSettings({ kind: "user", section: "account" }); }} className="rounded bg-input px-3 py-1.5 text-sm text-primary">
                Edit Profile
              </button>
            )}
          </>
        )}
        {canKick && member.id !== boot.me && (
          <button
            type="button"
            onClick={async () => {
              const res = await fetch(`/api/guilds/${guildId}/members/${member.id}`, {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ reason: "Kicked by moderator" }),
              });
              toast(res.ok ? `Kicked ${member.name}` : "Could not kick that member");
              await refresh();
              onClose();
            }}
            className="rounded bg-danger-soft px-3 py-1.5 text-sm"
          >
            Kick
          </button>
        )}
        {member.id !== boot.me && guild && (
          <button
            type="button"
            data-testid="profile-report"
            onClick={async () => {
              const res = await fetch("/api/reports", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ guildId: guild, targetType: "member", targetId: member.id, reason: "other" }),
              });
              const d = (await res.json().catch(() => ({}))) as { error?: string };
              toast(res.ok ? `Reported ${member.name} to the moderators` : d.error ?? "Could not send report");
              onClose();
            }}
            className="rounded bg-input px-3 py-1.5 text-sm ring-accent"
          >
            Report
          </button>
        )}
        {member.id !== boot.me && (
          <button
            type="button"
            data-testid="profile-block"
            onClick={async () => {
              const blocked = !(boot.settings.blocked ?? []).includes(member.id);
              const res = blocked
                ? await fetch("/api/blocks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memberId: member.id }) })
                : await fetch(`/api/blocks?memberId=${encodeURIComponent(member.id)}`, { method: "DELETE" });
              toast(res.ok ? (blocked ? `Blocked ${member.name}` : `Unblocked ${member.name}`) : "Could not update the block list");
              await refresh();
            }}
            className="rounded bg-input px-3 py-1.5 text-sm ring-accent"
          >
            {(boot.settings.blocked ?? []).includes(member.id) ? "Unblock" : "Block"}
          </button>
        )}
        {canBan && member.id !== boot.me && (
          <button
            type="button"
            onClick={async () => {
              const res = await fetch(`/api/guilds/${guildId}/bans`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ memberId: member.id, reason: "Banned by moderator" }),
              });
              toast(res.ok ? `Banned ${member.name}` : "Could not ban that member");
              await refresh();
              onClose();
            }}
            className="rounded bg-danger-soft px-3 py-1.5 text-sm"
          >
            Ban
          </button>
        )}
      </div>

      {member.bot && <p className="mt-3 text-xs text-muted">This member is a bot account.</p>}

      <div className="mt-3 grid gap-3 text-xs text-muted sm:grid-cols-2">
        <p data-testid="profile-joined">
          <span className="font-semibold uppercase tracking-wide">Joined</span>
          <br />
          <span className="text-primary">
            {member.createdAt ? new Date(member.createdAt).toLocaleDateString([], { year: "numeric", month: "long", day: "numeric" }) : "A while ago"}
          </span>
        </p>
        <p>
          <span className="font-semibold uppercase tracking-wide">Member since</span>
          <br />
          <span className="text-primary">{member.id}</span>
        </p>
      </div>

      {member.id !== boot.me && (
        <div className="mt-3">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
            Note <span className="font-normal normal-case">(only you can see this)</span>
          </p>
          <textarea
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              try {
                localStorage.setItem(`nexus-note-${memberId}`, e.target.value.slice(0, 300));
              } catch {
                /* private mode */
              }
            }}
            rows={2}
            maxLength={300}
            data-testid="profile-note"
            placeholder={`Add a private note about ${member.name}`}
            className="w-full rounded bg-input px-2 py-1.5 text-sm text-primary outline-none ring-accent"
          />
        </div>
      )}

      {(() => {
        const mine = bans.filter((b) => b.memberId === member.id);
        if (mine.length === 0) return null;
        return (
          <div className="mt-3" data-testid="profile-bans">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Ban history</p>
            {mine.map((b, i) => (
              <p key={`${b.ts}-${i}`} className="text-xs text-danger">
                {new Date(b.ts).toLocaleDateString()} · {b.reason || "No reason"} · by {boot.members.find((m) => m.id === b.by)?.name ?? b.by}
              </p>
            ))}
          </div>
        );
      })()}

      {guildId && guild && (boot.guildPermissions[guildId] ?? []).includes("MANAGE_ROLES") && (
        <MemberPermissionsPanel guildId={guildId} memberId={memberId} />
      )}

      {guild && (
        <div className="mt-4">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Roles</p>
          {roles.length === 0 && <p className="text-sm text-muted">No roles.</p>}
          <div className="flex flex-wrap gap-1.5">
            {roles.map((r) => (
              <span key={r.id} className="flex items-center gap-1.5 rounded bg-input px-2 py-0.5 text-xs text-primary">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} />
                {r.name}
                {canAssign && r.id !== guild && !r.managed && (
                  <button type="button" aria-label={`Remove role ${r.name}`} onClick={() => void toggleRole(r.id, false)} className="text-muted hover:text-danger">
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
          {canAssign && (
            <select
              aria-label="Add role"
              value=""
              onChange={(e) => {
                if (e.target.value) void toggleRole(e.target.value, true);
              }}
              className="mt-2 w-full rounded bg-input px-2 py-1.5 text-sm text-primary"
            >
              <option value="">Add role…</option>
              {boot.roles
                .filter((r) => r.guildId === guild && r.id !== guild && !r.memberIds.includes(member.id) && !r.managed)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
          )}
        </div>
      )}
    </Shell>
  );
}

function CreateGroupDmModal({ onClose }: { onClose: () => void }) {
  const { boot, refresh, selectChannel, toast } = useApp();
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState("");
  const others = boot.members.filter((m) => m.id !== boot.me && !m.bot);
  return (
    <Shell
      title="Create Group DM"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="rounded px-3 py-2 text-sm text-primary hover:underline">
            Cancel
          </button>
          <button
            type="button"
            disabled={picked.length < 2}
            onClick={async () => {
              const res = await fetch("/api/dm/group", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ recipientIds: picked, name: name.trim() || undefined }),
              });
              const data = (await res.json().catch(() => ({}))) as { channel?: { id: string }; error?: string };
              if (res.ok && data.channel) {
                await refresh();
                selectChannel(data.channel.id);
                onClose();
              } else toast(data.error ?? "Pick at least two people");
            }}
            className="rounded bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            Create Group DM
          </button>
        </>
      }
    >
      <label className="block text-xs font-semibold uppercase tracking-wide text-muted">
        Group name (optional)
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Design crew" className="mt-1 w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent" />
      </label>
      <p className="mt-4 mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Choose at least 2 people</p>
      {others.map((m) => (
        <label key={m.id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1.5 hover-row">
          <input
            type="checkbox"
            checked={picked.includes(m.id)}
            onChange={(e) => setPicked((p) => (e.target.checked ? [...p, m.id] : p.filter((x) => x !== m.id)))}
          />
          <span className="h-3 w-3 rounded-full" style={{ background: m.color }} />
          <span className="text-sm text-primary">{m.name}</span>
        </label>
      ))}
    </Shell>
  );
}
