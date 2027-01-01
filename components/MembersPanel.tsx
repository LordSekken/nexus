"use client";

import type { Member } from "@/lib/types";
import { initials, textOn } from "@/lib/avatar";

type Props = {
  members: Member[];
  meId: string;
  onStartDm: (memberId: string) => void;
};

function MemberRow({
  member,
  isMe,
  onStartDm,
}: {
  member: Member;
  isMe: boolean;
  onStartDm: (memberId: string) => void;
}) {
  const content = (
    <>
      <div className="relative">
        <div
          className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold"
          style={{ backgroundColor: member.color, color: textOn(member.color) }}
          aria-hidden
        >
          {initials(member.name)}
        </div>
        {member.online && (
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full dot-online ring-2 ring-[var(--c-side)]" />
        )}
      </div>
      <div className="min-w-0 text-left">
        <p
          className={`flex items-center gap-1.5 truncate text-sm ${
            member.online ? "text-primary" : "text-muted"
          }`}
        >
          {member.name}
          {isMe && <span className="text-xs text-muted">(you)</span>}
          {member.bot && (
            <span className="rounded surface-panel px-1 text-[10px] font-semibold leading-4 text-muted">
              BOT
            </span>
          )}
        </p>
        {!member.bot && member.role && (
          <p className="text-[10px] uppercase tracking-wide text-muted">{member.role}</p>
        )}
      </div>
    </>
  );

  if (isMe) {
    return (
      <div className="flex items-center gap-2 rounded-md px-2 py-1.5 hover-row">
        {content}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onStartDm(member.id)}
      title={`Message ${member.name}`}
      aria-label={`Message ${member.name}`}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 ring-accent hover-row"
    >
      {content}
    </button>
  );
}

export default function MembersPanel({ members, meId, onStartDm }: Props) {
  const online = members.filter((m) => m.online);
  const offline = members.filter((m) => !m.online);

  return (
    <div className="h-full space-y-4 overflow-y-auto p-3 scroll-thin">
      <div>
        <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">
          Online — {online.length}
        </p>
        {online.map((m) => (
          <MemberRow key={m.id} member={m} isMe={m.id === meId} onStartDm={onStartDm} />
        ))}
      </div>
      {offline.length > 0 && (
        <div>
          <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">
            Offline — {offline.length}
          </p>
          {offline.map((m) => (
            <MemberRow key={m.id} member={m} isMe={m.id === meId} onStartDm={onStartDm} />
          ))}
        </div>
      )}
    </div>
  );
}
