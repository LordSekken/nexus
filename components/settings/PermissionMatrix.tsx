"use client";

import { useState } from "react";
import { Check, X } from "@/components/icons";
import { useApp } from "@/components/AppContext";
import { PERMISSIONS, PERM_GROUPS, tracePermission, resolveOverwriteLevel } from "@/lib/permissions";
import type { Store } from "@/lib/types";

type Props = {
  targetId: string; // channel id or category id
  targetKind: "channel" | "category";
  guildId: string;
};

type TriState = "allow" | "deny" | "inherit";

const STATE_LABEL: Record<TriState, string> = { allow: "Allow", deny: "Deny", inherit: "Inherit" };

export default function PermissionMatrix({ targetId, targetKind, guildId }: Props) {
  const { boot, refresh, toast } = useApp();
  const roles = boot.roles.filter((r) => r.guildId === guildId).sort((a, b) => b.position - a.position);
  const members = boot.members.filter((m) => boot.roles.some((r) => r.guildId === guildId && r.memberIds.includes(m.id)));
  const [targetType, setTargetType] = useState<"role" | "member">("role");
  const [roleId, setRoleId] = useState(guildId);
  const [memberId, setMemberId] = useState(boot.me);
  const [busyPerm, setBusyPerm] = useState<string | null>(null);

  const targetKey = targetType === "role" ? roleId : memberId;
  const store = boot as unknown as Store;
  const channel = boot.channels.find((c) => c.id === targetId);
  const categoryId =
    targetKind === "category"
      ? targetId
      : channel?.type === "thread" && channel.parentId
        ? boot.channels.find((c) => c.id === channel.parentId)?.categoryId ?? null
        : channel?.categoryId ?? null;
  const parentChannelId = channel?.type === "thread" ? channel.parentId ?? null : null;

  const overwriteFor = (channelOrCatId: string | null) =>
    channelOrCatId
      ? boot.overwrites.find((o) => o.channelId === channelOrCatId && o.targetType === targetType && o.targetId === targetKey)
      : undefined;

  const stateAt = (channelOrCatId: string | null, perm: string): TriState => {
    const o = overwriteFor(channelOrCatId);
    if (!o) return "inherit";
    if (o.allow.includes(perm)) return "allow";
    if (o.deny.includes(perm)) return "deny";
    return "inherit";
  };

  const roleBase = (perm: string): boolean => {
    if (targetType === "role") {
      const r = boot.roles.find((x) => x.id === roleId);
      return !!r && (r.id === guildId ? r.permissions.includes(perm) : r.permissions.includes(perm));
    }
    const memberRoleIds = boot.roles.filter((r) => r.guildId === guildId && r.memberIds.includes(memberId)).map((r) => r.id);
    return boot.roles.some((r) => (r.id === guildId || memberRoleIds.includes(r.id)) && r.permissions.includes(perm));
  };

  const effective = (perm: string): { allowed: boolean; source: string } => {
    if (targetType === "member") {
      const t = tracePermission(store, memberId, targetKind === "channel" ? targetId : parentChannelId ?? "", perm);
      if (targetKind === "category") {
        // no channel: category overwrite or server base
        const catState = stateAt(categoryId, perm);
        if (catState !== "inherit") return { allowed: catState === "allow", source: "category" };
        return { allowed: roleBase(perm), source: "server" };
      }
      if (t.source === "admin") return { allowed: true, source: "administrator" };
      if (t.effective) {
        if (t.source === "channel") return { allowed: true, source: "channel override" };
        if (t.source === "category") return { allowed: true, source: "category override" };
        return { allowed: true, source: "server role" };
      }
      if (t.channel === "deny") return { allowed: false, source: "channel override" };
      if (t.category === "deny") return { allowed: false, source: "category override" };
      return { allowed: false, source: "not granted" };
    }
    // role target
    const base = roleBase(perm);
    if (roleId !== guildId && boot.roles.find((r) => r.id === roleId)?.permissions.includes("ADMINISTRATOR")) {
      return { allowed: true, source: "administrator" };
    }
    const chState = targetKind === "channel" ? stateAt(parentChannelId ?? targetId, perm) : "inherit";
    const catState = targetKind === "channel" || targetKind === "category" ? stateAt(categoryId, perm) : "inherit";
    if (chState !== "inherit") return { allowed: chState === "allow", source: "channel override" };
    if (catState !== "inherit") return { allowed: catState === "allow", source: "category override" };
    return { allowed: base, source: base ? "server role" : "not granted" };
  };

  async function setState(perm: string, state: TriState) {
    setBusyPerm(perm);
    const res = await fetch(`/api/channels/${targetId}/permissions`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetType, targetId: targetKey, perm, state }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      toast(data.error ?? "Could not update permission");
    }
    await refresh();
    setBusyPerm(null);
  }

  const inheritedLabel = (channelOrCatId: string | null, perm: string): string => {
    const st = stateAt(channelOrCatId, perm);
    if (st === "allow") return "Allowed here";
    if (st === "deny") return "Denied here";
    return "Inherited from above";
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="flex rounded bg-input p-0.5 text-sm">
          <button
            type="button"
            onClick={() => setTargetType("role")}
            className={`rounded px-3 py-1.5 ${targetType === "role" ? "bg-selected text-header" : "text-muted hover:text-primary"}`}
          >
            Roles
          </button>
          <button
            type="button"
            onClick={() => setTargetType("member")}
            className={`rounded px-3 py-1.5 ${targetType === "member" ? "bg-selected text-header" : "text-muted hover:text-primary"}`}
          >
            Members
          </button>
        </div>
        {targetType === "role" ? (
          <select aria-label="Choose role" value={roleId} onChange={(e) => setRoleId(e.target.value)} className="rounded bg-input px-3 py-1.5 text-sm text-primary">
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        ) : (
          <select aria-label="Choose member" value={memberId} onChange={(e) => setMemberId(e.target.value)} className="rounded bg-input px-3 py-1.5 text-sm text-primary">
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="mb-3 rounded-lg border border-[var(--c-divider)] bg-[var(--c-side)] p-3 text-xs text-muted">
        <p className="font-semibold text-primary">How inheritance works here</p>
        <p className="mt-1">
          1. Server roles set the base. 2. {targetKind === "category" ? "Channel overwrites and the category overwrite build on the server base" : categoryId ? "The category overwrite builds on the server base" : "No category is set, so the server base passes straight down"}. 3.{" "}
          {targetKind === "category" ? "The category passes its result down to every channel inside it." : parentChannelId ? "This thread inherits from its parent channel, then this channel override applies." : "This channel override applies last."} Use Allow, Deny or Inherit on each row.
        </p>
      </div>

      <div className="space-y-4">
        {PERM_GROUPS.map((group) => {
          const perms = PERMISSIONS.filter((p) => p.group === group);
          if (perms.length === 0) return null;
          return (
            <div key={group}>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{group} Permissions</h3>
              <div className="overflow-hidden rounded-lg border border-[var(--c-divider)]">
                {perms.map((p) => {
                  const here = stateAt(targetId, p.key);
                  const eff = effective(p.key);
                  const catState = targetKind === "channel" ? stateAt(categoryId, p.key) : null;
                  return (
                    <div key={p.key} className="flex flex-col gap-2 border-b border-[var(--c-divider)] px-3 py-2.5 last:border-b-0 md:flex-row md:items-center">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-primary">{p.label}</p>
                        <p className="text-xs text-muted">{p.description}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="rounded bg-input px-1.5 py-0.5 text-muted">
                            Server: {roleBase(p.key) ? "Allow" : "Inherit"} {targetType === "role" ? "" : "(from roles)"}
                          </span>
                          {targetKind === "channel" && categoryId && (
                            <span className="rounded bg-input px-1.5 py-0.5 text-muted">Category: {STATE_LABEL[catState ?? "inherit"]}</span>
                          )}
                          <span className="rounded bg-input px-1.5 py-0.5 text-muted">
                            {targetKind === "category" ? "Category" : "Channel"}: {STATE_LABEL[here]}
                          </span>
                          <span className={`rounded px-1.5 py-0.5 font-semibold ${eff.allowed ? "bg-accent-soft text-accent" : "bg-danger-soft"}`} data-testid={`effective-${p.key}`}>
                            Effective: {eff.allowed ? "Allowed" : "Denied"} ({eff.source})
                          </span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1" role="group" aria-label={`${p.label} overwrite`}>
                        {(["allow", "deny", "inherit"] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={busyPerm === p.key}
                            aria-pressed={here === st}
                            title={`${STATE_LABEL[st]} — ${inheritedLabel(targetId, p.key)}`}
                            onClick={() => void setState(p.key, st)}
                            className={`flex items-center gap-1 rounded border px-2 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                              here === st
                                ? st === "allow"
                                  ? "border-[var(--c-online)] bg-[var(--c-online)] text-white"
                                  : st === "deny"
                                    ? "border-[var(--c-danger)] bg-[var(--c-danger)] text-white"
                                    : "border-[var(--c-divider)] bg-selected text-header"
                                : "border-[var(--c-divider)] bg-input text-muted hover:text-primary"
                            }`}
                          >
                            {st === "allow" ? <Check size={12} /> : st === "deny" ? <X size={12} /> : <span aria-hidden>—</span>}
                            {STATE_LABEL[st]}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
