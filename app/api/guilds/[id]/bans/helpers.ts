import { getStore, requireGuildPerm } from "@/lib/store";

export { banMember, getStore, unbanMember } from "@/lib/store";

export function reqGuildPerm(guildId: string, actorId: string, perm: string): void {
  requireGuildPerm(getStore(), guildId, actorId, perm);
}
