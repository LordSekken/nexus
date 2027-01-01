import { beforeEach, describe, expect, it } from "vitest";
import { resetStore, getStore, setOverwrite, channelOverwriteState } from "@/lib/store";
import {
  PERMISSION_KEYS,
  tracePermission,
  resolveOverwriteLevel,
  guildPermission,
  isGuildMember,
} from "@/lib/permissions";

describe("permission engine", () => {
  beforeEach(() => {
    resetStore();
  });

  it("denies unknown or unassigned permissions at server level", () => {
    const s = getStore();
    expect(guildPermission(s, "g-nexus", "juno", "SEND_MESSAGES")).toBe(true);
    expect(guildPermission(s, "g-nexus", "juno", "MANAGE_GUILD")).toBe(false);
    expect(guildPermission(s, "g-nexus", "me", "ANYTHING")).toBe(true); // administrator
  });

  it("inherits a category deny down to its channels", () => {
    const s = getStore();
    const juno = tracePermission(s, "juno", "mod-chat", "VIEW_CHANNEL");
    expect(juno.category).toBe("deny");
    expect(juno.channel).toBe("inherit");
    expect(juno.effective).toBe(false);
    expect(juno.source).toBe("category");
  });

  it("lets a channel overwrite override the category deny", () => {
    const s = getStore();
    const mira = tracePermission(s, "mira", "mod-chat", "VIEW_CHANNEL");
    expect(mira.category).toBe("deny");
    expect(mira.channel).toBe("allow");
    expect(mira.effective).toBe(true);
    expect(mira.source).toBe("channel");
  });

  it("applies a member overwrite on top of role permissions", () => {
    const s = getStore();
    const theo = tracePermission(s, "theo", "dev-log", "SEND_MESSAGES");
    expect(theo.server).toBe("allow");
    expect(theo.channel).toBe("deny");
    expect(theo.effective).toBe(false);
    const juno = tracePermission(s, "juno", "dev-log", "SEND_MESSAGES");
    expect(juno.channel).toBe("inherit");
    expect(juno.effective).toBe(true);
    expect(juno.source).toBe("server");
  });

  it("lets category allow add a permission that the server does not grant", () => {
    const s = getStore();
    // Member role gets MENTION_EVERYONE from a category overwrite in Text Channels.
    expect(guildPermission(s, "g-nexus", "juno", "MENTION_EVERYONE")).toBe(false);
    const t = tracePermission(s, "juno", "general", "MENTION_EVERYONE");
    expect(t.server).toBe("inherit");
    expect(t.category).toBe("allow");
    expect(t.effective).toBe(true);
  });

  it("gives administrators every permission and bypasses channel denies", () => {
    const s = getStore();
    for (const key of PERMISSION_KEYS) {
      const t = tracePermission(s, "me", "mod-chat", key);
      expect(t.effective).toBe(true);
      expect(t.source).toBe("admin");
    }
  });

  it("inherits thread permissions from the parent channel and its category", () => {
    const s = getStore();
    const t = tracePermission(s, "mira", "thread-theme", "VIEW_CHANNEL");
    expect(t.effective).toBe(true);
    const s2 = getStore();
    expect(s2.channels.find((c) => c.id === "thread-theme")?.parentId).toBe("design");
  });

  it("handles tri-state overwrites: allow, deny, inherit", () => {
    const s = getStore();
    expect(channelOverwriteState("general", "role", "r-member", "ATTACH_FILES")).toBe("inherit");
    expect(resolveOverwriteLevel(s, "general", "g-nexus", "juno", "ATTACH_FILES")).toBe("inherit");
    setOverwrite("general", { targetType: "role", targetId: "r-member", perm: "ATTACH_FILES", state: "deny" }, "me");
    expect(channelOverwriteState("general", "role", "r-member", "ATTACH_FILES")).toBe("deny");
    expect(tracePermission(getStore(), "juno", "general", "ATTACH_FILES").effective).toBe(false);
    setOverwrite("general", { targetType: "role", targetId: "r-member", perm: "ATTACH_FILES", state: "allow" }, "me");
    expect(tracePermission(getStore(), "juno", "general", "ATTACH_FILES").effective).toBe(true);
    setOverwrite("general", { targetType: "role", targetId: "r-member", perm: "ATTACH_FILES", state: "inherit" }, "me");
    expect(channelOverwriteState("general", "role", "r-member", "ATTACH_FILES")).toBe("inherit");
    expect(getStore().overwrites.some((o) => o.channelId === "general")).toBe(false);
  });

  it("rejects overwrite changes from members without MANAGE_ROLES", () => {
    expect(() =>
      setOverwrite("general", { targetType: "role", targetId: "r-member", perm: "SEND_MESSAGES", state: "deny" }, "juno"),
    ).toThrow(/MANAGE_ROLES/);
  });

  it("tracks guild membership per server", () => {
    const s = getStore();
    expect(isGuildMember(s, "g-nexus", "me")).toBe(true);
    expect(isGuildMember(s, "g-drift", "me")).toBe(true);
    expect(isGuildMember(s, "g-nexus", "stranger")).toBe(false);
  });
});
