"use client";

import { useApp } from "./AppContext";
import type { MenuItem } from "./ContextMenu";
import Avatar, { presenceOf, presenceLabel } from "./Avatar";
import type { Member } from "@/lib/types";

type Props = {
  guildId: string | null;
  channelId?: string;
};

export default function MembersPanel({ guildId, channelId }: Props) {
  const { boot, openProfile, openMenu, canGuild, selectChannel, toast, refresh } = useApp();
  const isGuild = !!guildId;
  const members = isGuild
    ? boot.members.filter((m) => boot.roles.some((r) => r.guildId === guildId && r.memberIds.includes(m.id)))
    : boot.members;

  const roles = isGuild ? boot.roles.filter((r) => r.guildId === guildId) : [];

  const roleFor = (m: Member) =>
    roles
      .filter((r) => r.memberIds.includes(m.id) && r.id !== guildId)
      .sort((a, b) => b.position - a.position)[0] ?? null;

  const hoisted = roles.filter((r) => r.hoist && r.id !== guildId).sort((a, b) => b.position - a.position);

  const groups: Array<{ label: string; color?: string; members: Member[] }> = [];
  if (isGuild) {
    for (const r of hoisted) {
      const list = members.filter((m) => r.memberIds.includes(m.id) && roleFor(m)?.id === r.id);
      if (list.length) groups.push({ label: r.name, color: r.color, members: list });
    }
    const rest = members.filter((m) => !groups.some((g) => g.members.includes(m)));
    if (rest.length) groups.push({ label: "Members", members: rest });
  } else {
    groups.push({ label: "Members", members });
  }

  const memberMenu = (m: Member, x: number, y: number) => {
    if (!guildId) return;
    const items: MenuItem[] = [];
    items.push({ label: "Message", onClick: () => void startDm(m.id) });
    if (canGuild(guildId, "KICK_MEMBERS") && m.id !== boot.me) {
      items.push({
        label: "Kick",
        danger: true,
        onClick: async () => {
          const res = await fetch(`/api/guilds/${guildId}/members/${m.id}`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ reason: "Kicked by moderator" }),
          });
          toast(res.ok ? `Kicked ${m.name}` : "Could not kick that member");
          await refresh();
        },
      });
    }
    if (canGuild(guildId, "BAN_MEMBERS") && m.id !== boot.me) {
      items.push({
        label: "Ban",
        danger: true,
        onClick: async () => {
          const res = await fetch(`/api/guilds/${guildId}/bans`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ memberId: m.id, reason: "Banned by moderator" }),
          });
          toast(res.ok ? `Banned ${m.name}` : "Could not ban that member");
          await refresh();
        },
      });
    }
    if (canGuild(guildId, "MODERATE_MEMBERS") && m.id !== boot.me) {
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
            const parts = answer.trim().split(/\s+/);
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
    if (isGuild && m.id !== boot.me && !m.bot) {
      items.push({
        label: "Report Member",
        danger: true,
        onClick: async () => {
          const res = await fetch("/api/reports", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ guildId, targetType: "member", targetId: m.id, reason: "other" }),
          });
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          toast(res.ok ? `Reported ${m.name} to the moderators` : data.error ?? "Could not send the report");
        },
      });
    }
    if (items.length > 1) openMenu({ x, y, items });
  };

  const startDm = async (memberId: string) => {
    const res = await fetch("/api/dm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { channel: { id: string } };
    await refresh();
    selectChannel(data.channel.id);
  };

  return (
    <div className="h-full space-y-4 overflow-y-auto p-2 scroll-thin" data-testid="members-panel">
      {groups.map((g) => (
        <div key={g.label}>
          <p className="px-2 pb-1 text-[12px] font-semibold uppercase tracking-wide text-muted">
            {g.label} — {g.members.length}
          </p>
          {g.members.map((m) => {
            const p = presenceOf(m);
            const role = roleFor(m);
            const timedOut =
              isGuild && boot.timeouts.some((t) => t.guildId === guildId && t.memberId === m.id && new Date(t.until).getTime() > Date.now());
            return (
              <div key={m.id} className="group relative flex items-center">
              <button
                type="button"
                onClick={() => openProfile(m.id, guildId)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  memberMenu(m, e.clientX, e.clientY);
                }}
                title={`${m.name} · ${presenceLabel(p)}`}
                className={`flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1 text-left ring-accent hover-row ${
                  p === "offline" ? "opacity-50" : ""
                }`}
              >
                <Avatar name={m.name} color={m.color} size={32} presence={p} bot={m.bot} showPresence ringColor="var(--c-side)" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[15px] font-medium" style={{ color: role?.color || "var(--c-text)" }}>
                      {m.name}
                    </span>
                    {m.id === boot.me && <span className="text-[11px] text-muted">(you)</span>}
                    {m.bot && (
                      <span className="rounded bg-accent px-1 text-[10px] font-semibold leading-4 text-white">BOT</span>
                    )}
                    {timedOut && (
                      <span
                        title="Timed out"
                        className="rounded bg-[var(--c-dnd)] px-1 text-[10px] font-semibold leading-4 text-white"
                      >
                        TIMEOUT
                      </span>
                    )}
                  </span>
                  {(m.status || (m.bot && m.role)) && (
                    <span className="block truncate text-[12px] text-muted">{m.status || m.role}</span>
                  )}
                </span>
              </button>
              {isGuild && m.id !== boot.me && !m.bot && (
                <button
                  type="button"
                  data-testid={`member-report-${m.id}`}
                  title={`Report ${m.name}`}
                  aria-label={`Report ${m.name}`}
                  onClick={async () => {
                    const res = await fetch("/api/reports", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ guildId, targetType: "member", targetId: m.id, reason: "other" }),
                    });
                    const data = (await res.json().catch(() => ({}))) as { error?: string };
                    toast(res.ok ? `Reported ${m.name} to the moderators` : data.error ?? "Could not send the report");
                  }}
                  className="ml-1 shrink-0 rounded px-1.5 py-0.5 text-[11px] text-muted ring-accent hover:text-primary opacity-0 group-hover:opacity-100 focus:opacity-100 max-md:opacity-100"
                >
                  Report
                </button>
              )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
