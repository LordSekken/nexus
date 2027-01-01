"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { PERM_GROUPS } from "@/lib/permissions";

type Row = {
  key: string;
  label: string;
  description: string;
  group: string;
  roleInherited: boolean;
  allow: boolean;
  deny: boolean;
  effective: boolean;
};
type Screen = { memberName: string; isAdmin: boolean; isOwner: boolean; canEdit: boolean; permissions: Row[] };

/** Member permissions: every permission with role-inherited / allow / deny states. Lives on the member profile. */
export default function MemberPermissionsPanel({ guildId, memberId }: { guildId: string; memberId: string }) {
  const { toast } = useApp();
  const [data, setData] = useState<Screen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/guilds/${guildId}/members/${memberId}/permissions`);
    const d = (await res.json().catch(() => ({}))) as Screen & { error?: string };
    if (!res.ok) {
      setError(d.error ?? "Could not load permissions");
      return;
    }
    setError(null);
    setData(d);
  }, [guildId, memberId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function setState(perm: string, state: "allow" | "deny" | "inherit") {
    if (busy) return;
    setBusy(perm);
    try {
      const res = await fetch(`/api/guilds/${guildId}/members/${memberId}/permissions`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perm, state }),
      });
      const d = (await res.json().catch(() => ({}))) as Screen & { error?: string };
      if (!res.ok) {
        toast(d.error ?? "Could not change the permission");
        return;
      }
      setData(d);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-4" data-testid="member-permissions-screen">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Member permissions</p>
      {error && <p className="text-xs text-danger">{error}</p>}
      {!data && !error && <p className="text-xs text-muted">Loading permissions…</p>}
      {data && (
        <>
          <p className="mb-2 text-xs text-muted">
            {data.isOwner
              ? "This member is the server owner and always has every permission."
              : data.isAdmin
                ? "This member has Administrator from a role, so every permission is on."
                : data.canEdit
                  ? "Allow or Deny gives or takes one permission for this member only, without a role. Inherit goes back to the roles."
                  : "You need Manage Roles to change member permissions."}
          </p>
          {PERM_GROUPS.map((group) => {
            const rows = data.permissions.filter((r) => r.group === group);
            if (rows.length === 0) return null;
            return (
              <div key={group} className="mb-3">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{group}</p>
                {rows.map((r) => {
                  const disabled = !data.canEdit || data.isOwner || busy === r.key;
                  const state: "allow" | "deny" | "inherit" = r.allow ? "allow" : r.deny ? "deny" : "inherit";
                  return (
                    <div key={r.key} data-testid={`member-perm-row-${r.key}`} className="border-b border-[var(--c-divider)] py-2 last:border-b-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 flex-1 text-sm font-medium text-primary">{r.label}</span>
                        <span className="text-[11px] text-muted" data-testid={`member-perm-role-${r.key}`}>
                          {r.roleInherited ? "From role" : "Not from role"}
                        </span>
                        <span
                          data-testid={`member-perm-effective-${r.key}`}
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            r.effective ? "bg-[var(--c-online)]/20 text-[var(--c-online)]" : "bg-input text-muted"
                          }`}
                        >
                          {r.effective ? "Allowed" : "Not allowed"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">{r.description}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label={`${r.label} for ${data.memberName}`}>
                        {(["allow", "deny", "inherit"] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            disabled={disabled}
                            aria-pressed={state === s}
                            data-testid={`member-perm-${s}-${r.key}`}
                            onClick={() => void setState(r.key, s)}
                            className={`rounded px-2.5 py-1 text-xs font-medium ring-accent disabled:opacity-40 ${
                              state === s ? (s === "deny" ? "bg-[var(--c-dnd)] text-white" : s === "allow" ? "bg-accent text-white" : "bg-selected text-primary") : "bg-input text-muted hover:text-primary"
                            }`}
                          >
                            {s === "allow" ? "Allow" : s === "deny" ? "Deny" : "Inherit"}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
