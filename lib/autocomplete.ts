import { publish } from "./events";

export type AutoChoice = { name: string; value: string };
type Pending = { botId: string; resolve: (choices: AutoChoice[]) => void };

const g = globalThis as unknown as { __nexusAutocomplete?: Map<string, Pending> };

function pending(): Map<string, Pending> {
  g.__nexusAutocomplete ??= new Map();
  return g.__nexusAutocomplete;
}

/** Ask a bot for autocomplete choices and wait a short time for its callback. Returns [] on timeout. */
export function waitForAutocomplete(botId: string, payload: Record<string, unknown>, timeoutMs = 900): Promise<AutoChoice[]> {
  return new Promise((resolve) => {
    const map = pending();
    const id = `auto-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const timer = setTimeout(() => {
      map.delete(id);
      resolve([]);
    }, timeoutMs);
    map.set(id, {
      botId,
      resolve: (choices) => {
        clearTimeout(timer);
        map.delete(id);
        resolve(choices);
      },
    });
    publish({
      type: "autocomplete.create",
      to: [botId],
      guildId: typeof payload.guild_id === "string" ? payload.guild_id : null,
      channelId: typeof payload.channel_id === "string" ? payload.channel_id : undefined,
      data: { id, type: "autocomplete", ...payload },
    });
  });
}

export function getPendingAutocomplete(id: string): Pending | undefined {
  return pending().get(id);
}

export function resolveAutocomplete(id: string, choices: AutoChoice[]): boolean {
  const entry = pending().get(id);
  if (!entry) return false;
  entry.resolve(choices);
  return true;
}

/** Test helper: the autocomplete requests that are waiting for a bot answer. */
export function listPendingAutocomplete(): Array<{ id: string; botId: string }> {
  return [...pending().entries()].map(([id, p]) => ({ id, botId: p.botId }));
}
