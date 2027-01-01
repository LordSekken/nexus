"use client";

import { useState } from "react";
import { X } from "@/components/icons";
import { useApp } from "./AppContext";
import Avatar, { presenceOf } from "./Avatar";

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function FriendsModal({ open, onClose }: Props) {
  const { boot, refresh, selectChannel, toast } = useApp();
  const [tab, setTab] = useState<"all" | "online" | "pending" | "add">("all");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const entries = boot.friends.map((f) => {
    const otherId = f.fromId === boot.me ? f.toId : f.fromId;
    const member = boot.members.find((m) => m.id === otherId);
    const incoming = f.toId === boot.me;
    return { f, member, incoming };
  });
  const accepted = entries.filter((e) => e.f.status === "accepted" && e.member);
  const pending = entries.filter((e) => e.f.status === "pending" && e.member);
  const shown = accepted.filter((e) => (tab === "online" ? presenceOf(e.member!) !== "offline" : true));

  async function respond(id: string, action: "accept" | "decline") {
    const res = await fetch(`/api/friends/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    toast(res.ok ? (action === "accept" ? "Friend request accepted" : "Friend request declined") : "Could not update request");
    await refresh();
  }

  async function remove(id: string) {
    await fetch(`/api/friends/${id}`, { method: "DELETE" });
    await refresh();
  }

  async function addFriend(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const res = await fetch("/api/friends", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (res.ok) {
      setName("");
      toast("Friend request sent");
      await refresh();
    } else {
      toast(data.error ?? "Could not send request");
    }
  }

  async function message(memberId: string) {
    const res = await fetch("/api/dm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { channel: { id: string } };
    await refresh();
    selectChannel(data.channel.id);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/60 max-md:items-end" onClick={onClose}>
      <div
        className="flex max-h-[80vh] w-[min(620px,94vw)] flex-col overflow-hidden rounded-xl surface-float shadow-2xl animate-pop max-md:h-[85vh] max-md:max-h-none max-md:w-full max-md:rounded-b-none max-md:rounded-t-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="Friends"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-1 border-b border-[var(--c-divider)] px-3 py-2 pt-safe">
          {(
            [
              ["all", "All"],
              ["online", "Online"],
              ["pending", `Pending${pending.length ? ` (${pending.length})` : ""}`],
              ["add", "Add Friend"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1.5 text-sm font-medium ring-accent ${
                tab === id ? "bg-selected text-header" : id === "add" && tab !== id ? "text-[var(--c-online)] hover:bg-hover" : "text-muted hover:text-primary hover:bg-hover"
              }`}
            >
              {label}
            </button>
          ))}
          <button type="button" onClick={onClose} aria-label="Close friends" className="ml-auto rounded p-1.5 text-muted hover:text-primary">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 scroll-thin">
          {tab === "add" && (
            <form onSubmit={addFriend} className="p-2">
              <h3 className="text-base font-semibold text-header">Add a Friend</h3>
              <p className="mb-2 text-sm text-muted">Enter a member name on this server. They will get a pending request.</p>
              <div className="flex gap-2">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Member name"
                  aria-label="Member name"
                  className="flex-1 rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent"
                />
                <button type="submit" disabled={busy || !name.trim()} className="rounded bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-40">
                  Send Request
                </button>
              </div>
            </form>
          )}

          {tab === "pending" && (
            <div>
              {pending.length === 0 && <p className="p-6 text-center text-sm text-muted">No pending requests.</p>}
              {pending.map(({ f, member, incoming }) => (
                <div key={f.id} className="flex items-center gap-3 rounded-lg px-3 py-2 hover-row">
                  <Avatar name={member!.name} color={member!.color} size={36} presence={presenceOf(member!)} showPresence ringColor="var(--c-float)" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-primary">{member!.name}</p>
                    <p className="text-xs text-muted">{incoming ? "Incoming friend request" : "Outgoing friend request"}</p>
                  </div>
                  {incoming && (
                    <>
                      <button type="button" onClick={() => void respond(f.id, "accept")} className="rounded bg-accent px-2 py-1 text-xs font-medium text-white">
                        Accept
                      </button>
                      <button type="button" onClick={() => void respond(f.id, "decline")} className="rounded bg-input px-2 py-1 text-xs text-primary">
                        Decline
                      </button>
                    </>
                  )}
                  {!incoming && (
                    <button type="button" onClick={() => void remove(f.id)} className="rounded bg-input px-2 py-1 text-xs text-muted">
                      Cancel
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {(tab === "all" || tab === "online") && (
            <div>
              {shown.length === 0 && <p className="p-6 text-center text-sm text-muted">No friends to show.</p>}
              {shown.map(({ f, member }) => {
                const p = presenceOf(member!);
                return (
                  <div key={f.id} className="flex items-center gap-3 rounded-lg px-3 py-2 hover-row">
                    <Avatar name={member!.name} color={member!.color} size={36} presence={p} showPresence ringColor="var(--c-float)" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-primary">{member!.name}</p>
                      <p className="text-xs text-muted">{member!.status || p}</p>
                    </div>
                    <button type="button" onClick={() => void message(member!.id)} className="rounded bg-accent px-2 py-1 text-xs font-medium text-white">
                      Message
                    </button>
                    <button type="button" onClick={() => void remove(f.id)} className="rounded bg-input px-2 py-1 text-xs text-muted">
                      Remove
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
