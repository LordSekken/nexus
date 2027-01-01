"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Search } from "@/components/icons";
import Avatar from "@/components/Avatar";
import { useApp } from "@/components/AppContext";
import type { Channel } from "@/lib/types";

type Post = {
  id: string;
  name: string;
  authorId: string;
  authorName: string;
  snippet: string;
  tags: string[];
  replyCount: number;
  messageCount: number;
  createdAt: string;
  lastActivityAt: string;
  resolved: boolean;
};

function when(iso: string): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const diff = Math.max(0, Date.now() - t);
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} d ago`;
  return new Date(iso).toLocaleDateString();
}

/** Forum channel: a list of posts (threads) with tags, sort, filters and a New Post box. */
export default function ForumView({ channel }: { channel: Channel }) {
  const { boot, openThread, toast, refresh, canChannel } = useApp();
  const canPost = canChannel(channel.id, "CREATE_THREADS") && canChannel(channel.id, "SEND_MESSAGES");
  const tags = channel.forumTags ?? [];
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [sort, setSort] = useState<"activity" | "latest">(channel.forumSort ?? "activity");
  const [tag, setTag] = useState("");
  const [query, setQuery] = useState("");
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [layout, setLayout] = useState<"list" | "gallery">(() => {
    try {
      return localStorage.getItem("nexus-forum-layout") === "gallery" ? "gallery" : "list";
    } catch {
      return "list";
    }
  });
  const canModerate = canChannel(channel.id, "MANAGE_THREADS");

  function pickLayout(next: "list" | "gallery") {
    setLayout(next);
    try {
      localStorage.setItem("nexus-forum-layout", next);
    } catch {
      /* private mode */
    }
  }

  async function toggleResolved(p: Post) {
    const res = await fetch(`/api/threads/${p.id}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resolved: !p.resolved }),
    });
    if (!res.ok) {
      toast("Could not update the post");
      return;
    }
    toast(p.resolved ? "Post reopened" : "Post resolved");
    await load();
  }

  const load = useCallback(async () => {
    const qs = new URLSearchParams({ sort });
    if (tag) qs.set("tag", tag);
    const res = await fetch(`/api/channels/${channel.id}/posts?${qs.toString()}`);
    const data = (await res.json().catch(() => ({}))) as { posts?: Post[] };
    setPosts(res.ok && Array.isArray(data.posts) ? data.posts : []);
  }, [channel.id, sort, tag]);

  useEffect(() => {
    void load();
  }, [load]);

  // Reload when the app refreshes its bootstrap (new posts, replies and unread counts come in over SSE).
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boot.channels, boot.unreadByChannel]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!posts) return null;
    if (!q) return posts;
    return posts.filter((p) => p.name.toLowerCase().includes(q) || p.snippet.toLowerCase().includes(q) || p.tags.some((t) => t.toLowerCase().includes(q)));
  }, [posts, query]);

  const toggleTag = (t: string) => setPicked((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : prev.length >= 5 ? prev : [...prev, t]));

  const submit = async () => {
    if (busy) return;
    if (!title.trim() || !content.trim()) {
      toast("Add a title and a first message");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/channels/${channel.id}/posts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), content: content.trim(), tags: picked }),
      });
      const data = (await res.json().catch(() => ({}))) as { post?: Post; error?: string };
      if (!res.ok || !data.post) {
        toast(data.error ?? "Could not create the post");
        return;
      }
      setTitle("");
      setContent("");
      setPicked([]);
      setComposing(false);
      if (tag) setTag("");
      if (sort !== "activity") setSort("activity");
      await refresh();
      await load();
      openThread(data.post.id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="chat-area">
      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <div className="sticky top-0 z-10 border-b border-[var(--c-divider)] bg-[var(--c-chat)] px-4 py-3 max-md:px-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xl text-muted" aria-hidden>
              #
            </span>
            <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold text-header">{channel.name}</h2>
            <span className="rounded-full bg-[var(--c-side)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Forum</span>
            <div className="flex rounded-md bg-[var(--c-side)] p-0.5 text-xs" role="group" aria-label="Post layout">
              <button
                type="button"
                aria-pressed={layout === "list"}
                data-testid="forum-layout-list"
                onClick={() => pickLayout("list")}
                className={`rounded px-2 py-1 ring-accent ${layout === "list" ? "bg-accent text-white" : "text-muted hover:text-primary"}`}
              >
                List
              </button>
              <button
                type="button"
                aria-pressed={layout === "gallery"}
                data-testid="forum-layout-gallery"
                onClick={() => pickLayout("gallery")}
                className={`rounded px-2 py-1 ring-accent ${layout === "gallery" ? "bg-accent text-white" : "text-muted hover:text-primary"}`}
              >
                Gallery
              </button>
            </div>
            {canPost && (
              <button
                type="button"
                onClick={() => setComposing((v) => !v)}
                data-testid="forum-new-post"
                className="flex items-center gap-1 rounded bg-accent px-3 py-1.5 text-sm font-medium text-white ring-accent"
              >
                <Plus size={15} /> New Post
              </button>
            )}
          </div>
          {channel.topic && <p className="mt-1 text-sm text-muted">{channel.topic}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <div className="flex rounded-md bg-[var(--c-side)] p-0.5 text-xs" role="group" aria-label="Sort posts">
              <button
                type="button"
                aria-pressed={sort === "activity"}
                data-testid="forum-sort-activity"
                onClick={() => setSort("activity")}
                className={`rounded px-2 py-1 ring-accent ${sort === "activity" ? "bg-accent text-white" : "text-muted hover:text-primary"}`}
              >
                Latest activity
              </button>
              <button
                type="button"
                aria-pressed={sort === "latest"}
                data-testid="forum-sort-latest"
                onClick={() => setSort("latest")}
                className={`rounded px-2 py-1 ring-accent ${sort === "latest" ? "bg-accent text-white" : "text-muted hover:text-primary"}`}
              >
                Newest
              </button>
            </div>
            <div className="flex min-w-[140px] flex-1 items-center gap-1.5 rounded-md bg-input px-2 py-1">
              <Search size={14} className="text-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search posts"
                aria-label="Search posts"
                className="min-w-0 flex-1 bg-transparent text-sm text-primary outline-none placeholder:text-muted"
              />
            </div>
          </div>
          {tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5" data-testid="forum-tag-filters">
              <button
                type="button"
                onClick={() => setTag("")}
                aria-pressed={tag === ""}
                className={`rounded-full px-2.5 py-0.5 text-xs ring-accent ${tag === "" ? "bg-accent text-white" : "bg-[var(--c-side)] text-muted hover:text-primary"}`}
              >
                All
              </button>
              {tags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTag(tag === t ? "" : t)}
                  aria-pressed={tag === t}
                  data-testid={`forum-tag-${t}`}
                  className={`rounded-full px-2.5 py-0.5 text-xs ring-accent ${tag === t ? "bg-accent text-white" : "bg-[var(--c-side)] text-muted hover:text-primary"}`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mx-auto w-full max-w-3xl p-4 max-md:p-3">
          {composing && canPost && (
            <div className="mb-4 rounded-lg border border-[var(--c-divider)] bg-[var(--c-side)] p-3" data-testid="forum-composer">
              <p className="mb-2 text-sm font-semibold text-header">New post in #{channel.name}</p>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Post title"
                aria-label="Post title"
                data-testid="forum-post-title"
                maxLength={80}
                className="mb-2 w-full rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent placeholder:text-muted"
              />
              {tags.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleTag(t)}
                      aria-pressed={picked.includes(t)}
                      data-testid={`forum-pick-tag-${t}`}
                      className={`rounded-full px-2.5 py-0.5 text-xs ring-accent ${picked.includes(t) ? "bg-accent text-white" : "bg-input text-muted hover:text-primary"}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={3}
                placeholder="Write the first message of the post"
                aria-label="Post message"
                data-testid="forum-post-content"
                className="mb-2 w-full resize-y rounded bg-input px-3 py-2 text-sm text-primary outline-none ring-accent placeholder:text-muted"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setComposing(false)} className="rounded px-3 py-1.5 text-sm text-primary hover:underline">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={busy || !title.trim() || !content.trim()}
                  data-testid="forum-post-submit"
                  className="rounded bg-accent px-4 py-1.5 text-sm font-medium text-white ring-accent disabled:opacity-40"
                >
                  Post
                </button>
              </div>
            </div>
          )}

          {shown === null && <p className="text-sm text-muted">Loading posts…</p>}
          {shown?.length === 0 && (
            <div className="rounded-lg border border-dashed border-[var(--c-divider)] p-6 text-center" data-testid="forum-empty">
              <p className="text-sm font-medium text-primary">{posts?.length === 0 ? "No posts yet" : "No posts match your filter"}</p>
              <p className="mt-1 text-xs text-muted">
                {posts?.length === 0 ? "Start the first one with New Post." : "Clear the search or pick another tag."}
              </p>
            </div>
          )}
          <div
            className={layout === "gallery" ? "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" : "flex flex-col gap-2"}
            data-testid={layout === "gallery" ? "forum-gallery" : "forum-list"}
          >
            {(shown ?? []).map((p) => {
              const author = boot.members.find((m) => m.id === p.authorId);
              const canResolve = p.authorId === boot.me || canModerate;
              return (
                <div
                  key={p.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openThread(p.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openThread(p.id);
                    }
                  }}
                  data-testid={`forum-post-${p.id}`}
                  className={`cursor-pointer rounded-lg border border-[var(--c-divider)] bg-[var(--c-side)] p-3 text-left ring-accent hover:bg-hover ${
                    p.resolved ? "border-l-4 border-l-[var(--c-online)]" : ""
                  } ${layout === "gallery" ? "flex min-h-[150px] flex-col" : ""}`}
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={`min-w-0 flex-1 break-words font-semibold text-header ${layout === "gallery" ? "text-base" : "text-[15px]"}`}>{p.name}</span>
                    {p.resolved && (
                      <span data-testid={`forum-resolved-${p.id}`} className="rounded-full bg-[var(--c-online)]/20 px-2 py-0.5 text-[11px] font-semibold text-[var(--c-online)]">
                        Resolved
                      </span>
                    )}
                    {p.tags.map((t) => (
                      <span key={t} className="rounded-full bg-[var(--c-accent)]/20 px-2 py-0.5 text-[11px] font-medium text-accent">
                        {t}
                      </span>
                    ))}
                  </span>
                  <span className={`mt-1 block text-sm text-muted ${layout === "gallery" ? "line-clamp-4 flex-1 whitespace-pre-wrap" : "truncate"}`}>{p.snippet}</span>
                  <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    <span className="flex items-center gap-1.5">
                      <Avatar name={author?.name ?? p.authorName} color={author?.color ?? "#6b8afd"} size={18} />
                      {author?.name ?? p.authorName}
                    </span>
                    <span>{when(p.createdAt)}</span>
                    <span className="font-medium text-primary" data-testid={`forum-replies-${p.id}`}>
                      {p.replyCount} {p.replyCount === 1 ? "reply" : "replies"}
                    </span>
                    <span>last activity {when(p.lastActivityAt)}</span>
                    {canResolve && (
                      <button
                        type="button"
                        data-testid={`forum-resolve-${p.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void toggleResolved(p);
                        }}
                        className="ml-auto rounded bg-input px-2 py-0.5 text-[11px] font-semibold text-primary ring-accent"
                      >
                        {p.resolved ? "Reopen" : "Mark resolved"}
                      </button>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
