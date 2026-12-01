import { useEffect, useState } from "react";
import type { BotLibrary } from "../../../shared/bot-library";
import { relayLink } from "@/lib/relay-server";
import { api } from "@/state/api";
import type { Bot } from "@/state/store";
import { knownThreads } from "./library-items";

/** What the bot made in all of its conversations (GET /api/bots/:id/library), read when the Library tab opens and again
 * when the bot gains, loses or switches a conversation; null until it answers, or if it cannot. */
export function useBotLibrary(bot: Pick<Bot, "id" | "threadId" | "tasks">): BotLibrary | null {
  const connection = relayLink();
  const key = `${bot.id}:${bot.threadId}:${[...knownThreads(bot)].sort().join(",")}`;
  const [library, setLibrary] = useState<{ key: string; connection: typeof connection; library: BotLibrary } | null>(null);
  useEffect(() => {
    const request = new AbortController();
    api<BotLibrary>(`/api/bots/${encodeURIComponent(bot.id)}/library`, { signal: request.signal })
      .then((answer) => {
        if (!request.signal.aborted && connection === relayLink() && Array.isArray(answer?.pages) && Array.isArray(answer.apps) && Array.isArray(answer.files)) {
          setLibrary({ key, connection, library: answer });
        }
      })
      .catch(() => {});
    return () => request.abort();
  }, [bot.id, key, connection]);
  return library?.key === key && library.connection === connection ? library.library : null;
}
