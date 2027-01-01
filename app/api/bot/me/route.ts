import { NextRequest } from "next/server";
import { errorResponse, isBotRequest, json } from "@/lib/http";
import { canAccessChannel, getStore, listCommands } from "@/lib/store";

/** Bot handshake: GET /api/bot/me with Authorization: Bearer <token>. */
export async function GET(req: NextRequest) {
  try {
    if (!isBotRequest(req)) return json({ error: "Bot token required (Authorization: Bearer <token>)" }, 401);
    const header = req.headers.get("authorization") ?? "";
    const token = header.replace(/^Bearer\s+/i, "").trim();
    const s = getStore();
    const bot = s.bots.find((b) => b.token === token);
    if (!bot) return json({ error: "Invalid bot token" }, 401);
    const member = s.members.find((m) => m.id === bot.id);
    const guilds = s.guilds.filter((g) => bot.guildIds.includes(g.id));
    const channels = s.channels
      .filter((c) => c.guildId && bot.guildIds.includes(c.guildId) && c.type !== "thread" && canAccessChannel(s, bot.id, c.id))
      .map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        guildId: c.guildId,
        canSend: c.type !== "voice" && canAccessChannel(s, bot.id, c.id),
      }));
    const roles = s.roles.filter((r) => r.memberIds.includes(bot.id)).map((r) => ({ id: r.id, name: r.name, permissions: r.permissions }));
    return json({
      bot: { id: bot.id, name: bot.name, ownerId: bot.ownerId },
      member,
      guilds,
      channels,
      roles,
      commands: listCommands().filter((c) => c.guildId === null || bot.guildIds.includes(c.guildId)),
      gateway: {
        url: "/api/events",
        transport: "Server-Sent Events",
        auth: "Authorization: Bearer <token>",
        note: "Connect once and read event: nexus frames; no polling needed.",
      },
      endpoints: {
        sendMessage: "POST /api/messages { channelId, text }",
        react: "POST /api/messages/react { id, emoji }",
        editMessage: "PATCH /api/messages/<id> { text }",
        deleteMessage: "DELETE /api/messages/<id>",
        messages: "GET /api/messages?channelId=<id>",
        typing: "POST /api/channels/<id>/typing",
        search: "GET /api/search?q=<text>",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
