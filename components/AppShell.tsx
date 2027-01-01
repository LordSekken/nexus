"use client";

import { useCallback, useEffect, useState } from "react";
import type { Bootstrap, Channel } from "@/lib/types";
import ChatArea from "@/components/chat/ChatArea";
import Sidebar from "@/components/Sidebar";
import MembersPanel from "@/components/MembersPanel";
import SearchModal from "@/components/SearchModal";
import Header from "@/components/Header";

type Props = {
  bootstrap: Bootstrap;
};

export default function AppShell({ bootstrap }: Props) {
  const { members, me } = bootstrap;
  const [channels, setChannels] = useState<Channel[]>(bootstrap.channels);
  const [activeId, setActiveId] = useState("general");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [membersVisible, setMembersVisible] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [unread, setUnread] = useState<Record<string, number>>(() =>
    Object.fromEntries(bootstrap.channels.map((c) => [c.id, c.unread])),
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const selectChannel = useCallback(
    (channelId: string) => {
      setActiveId(channelId);
      setUnread((prev) => ({ ...prev, [channelId]: 0 }));
      setMobileOpen(false);
      setSearchOpen(false);
    },
    [],
  );

  const startDm = useCallback(
    async (memberId: string) => {
      const res = await fetch("/api/dm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { channel: Channel };
      setChannels((prev) =>
        prev.some((c) => c.id === data.channel.id) ? prev : [...prev, data.channel],
      );
      selectChannel(data.channel.id);
    },
    [selectChannel],
  );

  const withUnread = (c: Channel): Channel => ({ ...c, unread: unread[c.id] ?? 0 });
  const active =
    channels.find((c) => c.id === activeId) ?? channels[0] ?? {
      id: "general",
      name: "general",
      topic: "",
      unread: 0,
    };

  return (
    <div className="flex h-dvh overflow-hidden surface-chat text-primary">
      <Sidebar
        channels={channels.map(withUnread)}
        members={members}
        meId={me}
        activeId={active.id}
        onSelect={selectChannel}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <Header
          channel={active}
          membersVisible={membersVisible}
          onToggleMembers={() => setMembersVisible((v) => !v)}
          onOpenSidebar={() => setMobileOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
        />
        <ChatArea key={active.id} channel={active} members={members} meId={me} />
      </main>

      {membersVisible && (
        <aside className="hidden w-56 shrink-0 surface-side lg:block">
          <MembersPanel members={members} meId={me} onStartDm={startDm} />
        </aside>
      )}

      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onJump={selectChannel}
      />
    </div>
  );
}
