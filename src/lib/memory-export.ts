import { t } from "./i18n";
import { fetchMemoryDoc, fetchMemoryJournal, fetchMemoryOverview, MEMORY_INDEX, type MemoryDoc } from "./memory";
import { relayLink } from "./relay-server";

export async function exportMemory(botId: string, mine: boolean, signal?: AbortSignal) {
  const connection = relayLink();
  const checkConnection = () => {
    signal?.throwIfAborted();
    if (connection !== relayLink()) throw new Error(t("memory.exportFailed"));
  };
  checkConnection();
  const overview = await fetchMemoryOverview(botId, mine, signal);
  if (typeof overview.botId !== "string" || (!mine && overview.botId !== botId)) throw new Error(t("memory.exportFailed"));

  const paths = new Set([MEMORY_INDEX, ...overview.topics.map(({ path }) => path), ...overview.logs.map(({ path }) => path)]);
  const files: Array<Pick<MemoryDoc, "path" | "hash" | "text">> = [];
  for (const path of paths) {
    checkConnection();
    const doc = await fetchMemoryDoc(botId, path, mine, signal);
    if (doc.path !== path || typeof doc.exists !== "boolean") throw new Error(t("memory.exportFailed"));
    if (doc.exists) files.push({ path, hash: doc.hash, text: doc.text });
  }

  checkConnection();
  if (mine && (await fetchMemoryOverview(botId, true, signal)).botId !== overview.botId) throw new Error(t("memory.exportFailed"));
  const entries = mine ? [] : await fetchMemoryJournal(botId, undefined, signal);
  const currentPaths = new Set(files.map(({ path }) => path));
  const provenance = entries.flatMap(({ botId: source, id, path, at, actor, via, kind, threadId, threadTitle, beforeHash, afterHash }) =>
    source === botId && currentPaths.has(path)
      ? [{ id, path, at, actor, via, kind, threadId, threadTitle, beforeHash, afterHash }]
      : [],
  );
  checkConnection();
  return { version: 1, botId, scope: mine ? "personal" : "bot", exportedAt: new Date().toISOString(), files, provenance };
}

export function downloadMemory(botName: string, data: Awaited<ReturnType<typeof exportMemory>>): void {
  const name = botName.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().slice(0, 100) || "bot";
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}-${data.scope === "personal" ? "personal-" : ""}memory.json`;
  try {
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
