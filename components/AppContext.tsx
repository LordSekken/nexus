"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Bootstrap, UserSettings } from "@/lib/types";
import type { MenuItem } from "./ContextMenu";
import type { VoiceApi } from "./useVoice";

export type SettingsScreen =
  | { kind: "user"; section: string }
  | { kind: "guild"; guildId: string; section: string }
  | { kind: "role"; guildId: string; roleId: string; sub?: "display" | "permissions" | "members" }
  | { kind: "channel"; guildId: string; channelId: string; section: string }
  | { kind: "category"; guildId: string; categoryId: string; section: string };

export type ModalState =
  | { kind: "create-server" }
  | { kind: "create-channel"; guildId: string; categoryId?: string | null }
  | { kind: "create-category"; guildId: string }
  | { kind: "invite"; guildId: string; channelId?: string }
  | { kind: "profile"; memberId: string; guildId?: string | null }
  | { kind: "create-group-dm" }
  | { kind: "discover" }
  | null;

export type AppCtxValue = {
  boot: Bootstrap;
  refresh: () => Promise<void>;
  toast: (msg: string) => void;
  selectChannel: (channelId: string) => void;
  selectGuild: (guildId: string | null) => void;
  openThread: (threadId: string) => void;
  openSettings: (route: SettingsScreen) => void;
  openProfile: (memberId: string, guildId?: string | null) => void;
  openMenu: (menu: { x: number; y: number; items: MenuItem[]; header?: ReactNode }) => void;
  openModal: (m: ModalState) => void;
  closeModal: () => void;
  canGuild: (guildId: string | null | undefined, perm: string) => boolean;
  canChannel: (channelId: string, perm: string) => boolean;
  saveSettings: (patch: Partial<UserSettings>) => Promise<void>;
  isBotUser: boolean;
  voice: VoiceApi;
};

export const AppCtx = createContext<AppCtxValue | null>(null);

export function useApp(): AppCtxValue {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error("useApp must be used inside AppShell");
  return ctx;
}
