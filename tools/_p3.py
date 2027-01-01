import io, os

def rw(p, pairs):
    s = io.open(p, encoding='utf8', newline='').read().replace('\r\n', '\n')
    for a, b in pairs:
        if a not in s: raise SystemExit('MISSING ' + p + ': ' + a[:120])
        s = s.replace(a, b, 1)
    io.open(p, 'w', encoding='utf8', newline='\n').write(s)
    print('ok', p)

def mk(p, text):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    io.open(p, 'w', encoding='utf8', newline='\n').write(text)
    print('new', p)

rw('lib/types.ts', [
 ('''  /** Forum posts (threads in a forum): chosen tags. */
  tags?: string[];''', '''  /** Forum posts and threads: chosen tags. */
  tags?: string[];
  /** Text/announcement channels: tags a normal thread can use (optional, empty = any tag). */
  threadTags?: string[];
  /** Forum channels: auto-archive posts with no activity after this many hours (0 = off). */
  forumArchiveHours?: number;
  /** Forum posts: marked resolved by the author or a moderator. */
  postResolved?: boolean;'''),
])

rw('lib/store.ts', [
 # createThread tags for non-forum parents too
 ('''  let tags: string[] | undefined;
  if (parent.type === "forum") {
    const allowed = parent.forumTags ?? [];
    tags = [...new Set((input.tags ?? []).map((t) => String(t).trim()).filter((t) => allowed.includes(t)))].slice(0, 5);
  }''', '''  let tags: string[] | undefined;
  const cleanTags = [...new Set((input.tags ?? []).map((t) => String(t).trim().slice(0, 24)).filter(Boolean))].slice(0, 5);
  if (parent.type === "forum") {
    const allowed = parent.forumTags ?? [];
    tags = cleanTags.filter((t) => allowed.includes(t));
  } else if (cleanTags.length > 0) {
    const allowed = parent.threadTags ?? [];
    const picked = allowed.length > 0 ? cleanTags.filter((t) => allowed.includes(t)) : cleanTags;
    if (picked.length > 0) tags = picked;
  }'''),
 # updateChannel patch type + handling
 ('''    forumTags?: string[];
    forumSort?: "latest" | "activity";
  },
  actorId = ME,
): Channel {''', '''    forumTags?: string[];
    forumSort?: "latest" | "activity";
    forumArchiveHours?: number;
    threadTags?: string[];
  },
  actorId = ME,
): Channel {'''),
 ('''  if (patch.forumSort !== undefined) {
    if (patch.forumSort !== "latest" && patch.forumSort !== "activity") throw new ApiError(400, "forumSort must be latest or activity");
    ch.forumSort = patch.forumSort;
  }''', '''  if (patch.forumSort !== undefined) {
    if (patch.forumSort !== "latest" && patch.forumSort !== "activity") throw new ApiError(400, "forumSort must be latest or activity");
    ch.forumSort = patch.forumSort;
  }
  if (patch.forumArchiveHours !== undefined) {
    if (ch.type !== "forum") throw new ApiError(400, "Only forum channels have auto-archive");
    const hours = Number(patch.forumArchiveHours);
    if (!Number.isFinite(hours) || hours < 0) throw new ApiError(400, "forumArchiveHours must be 0 or more hours");
    ch.forumArchiveHours = Math.min(24 * 365, Math.round(hours));
    addAudit(s, ch.guildId, actorId, "CHANNEL_UPDATE", `#${ch.name} auto-archive`, ch.forumArchiveHours ? `${ch.forumArchiveHours} hours` : "off");
  }
  if (patch.threadTags !== undefined) {
    if (ch.type !== "text" && ch.type !== "announcement") throw new ApiError(400, "Only text and announcement channels have thread tags");
    const list = [...new Set((Array.isArray(patch.threadTags) ? patch.threadTags : []).map((t) => String(t).trim().slice(0, 24)).filter(Boolean))].slice(0, 20);
    ch.threadTags = list;
    addAudit(s, ch.guildId, actorId, "CHANNEL_UPDATE", `#${ch.name} thread tags`, list.join(", ") || "any");
  }'''),
 # ForumPostView resolved
 ('''  createdAt: string;
  lastActivityAt: string;
};

/** Posts of a forum channel (threads with their first message) sorted by newest or latest activity. */''', '''  createdAt: string;
  lastActivityAt: string;
  resolved: boolean;
};

/** Auto-archive forum posts with no activity for forum.forumArchiveHours. Returns how many were archived. */
export function autoArchiveForumPosts(channelId: string, nowMs = Date.now()): number {
  const s = getStore();
  const forum = s.channels.find((c) => c.id === channelId);
  if (!forum || forum.type !== "forum" || !forum.forumArchiveHours || forum.forumArchiveHours <= 0) return 0;
  const cutoff = nowMs - forum.forumArchiveHours * 3600 * 1000;
  let count = 0;
  for (const t of s.channels) {
    if (t.type !== "thread" || t.parentId !== forum.id || t.archived) continue;
    const msgs = s.messages.filter((m) => m.channelId === t.id);
    const last = msgs.reduce((a, m) => (m.ts > a ? m.ts : a), t.createdAt ?? "");
    if (new Date(last).getTime() < cutoff) {
      t.archived = true;
      t.archivedAt = new Date(nowMs).toISOString();
      t.archivedBySystem = true;
      count++;
    }
  }
  if (count > 0) {
    addAudit(s, forum.guildId!, ME, "THREAD_ARCHIVE", `#${forum.name}: ${count} inactive post${count === 1 ? "" : "s"}`);
    persist(s);
    publish({ type: "channel.update", guildId: forum.guildId, channelId: forum.id });
  }
  return count;
}

/** Mark a forum post resolved or open again (author or Manage Threads). */
export function setForumPostResolved(threadId: string, resolved: boolean, actorId = ME): Channel {
  const s = getStore();
  const thread = requireChannel(s, threadId);
  if (thread.type !== "thread") throw new ApiError(400, "Only threads and forum posts can be resolved");
  const parent = thread.parentId ? s.channels.find((c) => c.id === thread.parentId) : undefined;
  if (!parent || parent.type !== "forum") throw new ApiError(400, "Only forum posts can be marked resolved");
  if (thread.ownerId !== actorId) requireChannelPerm(s, parent.id, actorId, "MANAGE_THREADS");
  thread.postResolved = !!resolved;
  addAudit(s, parent.guildId!, actorId, resolved ? "POST_RESOLVED" : "POST_REOPENED", `${thread.name} (#${parent.name})`);
  persist(s);
  publish({ type: "channel.update", guildId: parent.guildId, channelId: parent.id, data: { thread } });
  return thread;
}

/** Posts of a forum channel (threads with their first message) sorted by newest or latest activity. */'''),
 ('''  const sort = opts.sort === "latest" ? "latest" : opts.sort === "activity" ? "activity" : forum.forumSort === "latest" ? "latest" : "activity";
  const tag = (opts.tag ?? "").trim();''', '''  // Archive posts that have had no activity for the forum's archive-after setting.
  autoArchiveForumPosts(channelId);
  const sort = opts.sort === "latest" ? "latest" : opts.sort === "activity" ? "activity" : forum.forumSort === "latest" ? "latest" : "activity";
  const tag = (opts.tag ?? "").trim();'''),
 ('''      createdAt: t.createdAt ?? first?.ts ?? new Date(0).toISOString(),
      lastActivityAt: last?.ts ?? t.createdAt ?? new Date(0).toISOString(),
    });''', '''      createdAt: t.createdAt ?? first?.ts ?? new Date(0).toISOString(),
      lastActivityAt: last?.ts ?? t.createdAt ?? new Date(0).toISOString(),
      resolved: !!t.postResolved,
    });'''),
])

# Channel type archivedBySystem
rw('lib/types.ts', [
 ('''  /** Forum posts: marked resolved by the author or a moderator. */
  postResolved?: boolean;''', '''  /** Forum posts: marked resolved by the author or a moderator. */
  postResolved?: boolean;
  /** Threads archived by the forum auto-archive setting. */
  archivedBySystem?: boolean;'''),
])

rw('app/api/channels/[id]/route.ts', [
 ('''        forumSort: data.forumSort === "latest" || data.forumSort === "activity" ? data.forumSort : undefined,
      },''', '''        forumSort: data.forumSort === "latest" || data.forumSort === "activity" ? data.forumSort : undefined,
        forumArchiveHours: data.forumArchiveHours !== undefined ? Number(data.forumArchiveHours) : undefined,
        threadTags: Array.isArray(data.threadTags) ? data.threadTags.map(String) : undefined,
      },'''),
])

rw('app/api/channels/[id]/threads/route.ts', [
 ('''      messageId: typeof data.messageId === "string" ? data.messageId : undefined,
      actorId: actorId(req),
    });''', '''      messageId: typeof data.messageId === "string" ? data.messageId : undefined,
      tags: Array.isArray(data.tags) ? data.tags.map(String) : undefined,
      actorId: actorId(req),
    });'''),
])

mk('app/api/threads/[id]/resolve/route.ts', '''import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { setForumPostResolved } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

/** POST { resolved?: boolean } - mark a forum post resolved (default true) or open again (false). */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    const resolved = data.resolved !== false;
    return json({ thread: setForumPostResolved(id, resolved, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}
''')

# ---- SettingsRoot: forum archive select + thread tags input + PATCH body
rw('components/SettingsRoot.tsx', [
 ('''                  <Field label="Default sort" hint="How posts are ordered when the forum opens.">
                    <select
                      data-testid="forum-sort-select"
                      value={form.forumSort ?? channel.forumSort ?? "activity"}
                      disabled={!canManage}
                      onChange={(e) => setForm({ ...form, forumSort: e.target.value })}
                      className={inputCls}
                    >
                      <option value="activity">Latest activity</option>
                      <option value="latest">Newest posts</option>
                    </select>
                  </Field>
                </>
              )}''', '''                  <Field label="Default sort" hint="How posts are ordered when the forum opens.">
                    <select
                      data-testid="forum-sort-select"
                      value={form.forumSort ?? channel.forumSort ?? "activity"}
                      disabled={!canManage}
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
              )}'''),
 ('''                        forumSort: channel.type === "forum" ? form.forumSort ?? channel.forumSort ?? "activity" : undefined,''', '''                        forumSort: channel.type === "forum" ? form.forumSort ?? channel.forumSort ?? "activity" : undefined,
                        forumArchiveHours: channel.type === "forum" ? Number(form.forumArchiveHours ?? channel.forumArchiveHours ?? 0) : undefined,
                        threadTags: channel.type === "text" || channel.type === "announcement" ? (form.threadTags ?? (channel.threadTags ?? []).join(", ")).split(",").map((t) => t.trim()).filter(Boolean) : undefined,'''),
])

# ---- AppShell thread panel header: tags + resolved
rw('components/AppShell.tsx', [
 ('''                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-header">{thread.name}</span>
                    <span className="hidden text-xs text-muted sm:block">Thread</span>''', '''                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-header">{thread.name}</span>
                    {(thread.tags ?? []).slice(0, 3).map((t) => (
                      <span key={t} data-testid={`thread-tag-${t}`} className="hidden max-w-[90px] truncate rounded-full bg-[var(--c-accent)]/20 px-2 py-0.5 text-[11px] font-medium text-accent sm:inline">
                        {t}
                      </span>
                    ))}
                    {thread.postResolved && (
                      <span data-testid="thread-resolved" className="rounded-full bg-[var(--c-online)]/20 px-2 py-0.5 text-[11px] font-semibold text-[var(--c-online)]">
                        Resolved
                      </span>
                    )}
                    {(() => {
                      const parent = thread.parentId ? boot.channels.find((c) => c.id === thread.parentId) : undefined;
                      if (parent?.type !== "forum") return null;
                      const canResolve = thread.ownerId === boot.me || (boot.channelPermissions[parent.id] ?? []).includes("MANAGE_THREADS");
                      if (!canResolve) return null;
                      return (
                        <button
                          type="button"
                          data-testid="thread-resolve"
                          onClick={async () => {
                            const res = await fetch(`/api/threads/${thread.id}/resolve`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ resolved: !thread.postResolved }),
                            });
                            if (res.ok) await refresh();
                          }}
                          className="shrink-0 rounded bg-input px-2 py-1 text-[11px] font-semibold text-primary ring-accent"
                        >
                          {thread.postResolved ? "Reopen" : "Resolve"}
                        </button>
                      );
                    })()}
                    <span className="hidden text-xs text-muted sm:block">Thread</span>'''),
])
