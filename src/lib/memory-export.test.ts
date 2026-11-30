import { afterEach, expect, it, vi } from "vitest";

import { exportMemory } from "./memory-export";

afterEach(() => vi.unstubAllGlobals());

const overview = {
  botId: "scout",
  workspacePath: "/private/workspaces/scout",
  topics: [{ path: "memory/project notes.md" }],
  logs: [{ path: "memory/log/2026-11-29.md" }, { path: "memory/log/removed.md" }],
  lendingReview: { token: "not-for-export" },
};

it("exports current memory files and only the exposed provenance for those files", async () => {
  const row = {
    botId: "scout", id: "change-1", path: "memory/project notes.md", actor: "bot", at: 1, via: "turn",
    threadId: "thread", threadTitle: "Planning", kind: "edited", beforeHash: "before", afterHash: "after",
    before: "historical contents", diff: "removed private text",
  };
  const fetch = vi.fn(async (input: string) => {
    const url = new URL(input, "http://test");
    const path = url.searchParams.get("path");
    if (path) return Response.json({ exists: !path.endsWith("/removed.md"), path, text: `text in ${path}`, hash: "after" });
    if (url.pathname.endsWith("/journal")) return Response.json({ entries: [
      row, { ...row, botId: "other" }, { ...row, path: "SOUL.md" }, { ...row, path: "memory/log/removed.md" },
    ] });
    return Response.json(overview);
  });
  vi.stubGlobal("fetch", fetch);

  const result = await exportMemory("scout", false);
  expect(result).toMatchObject({ version: 1, botId: "scout", scope: "bot" });
  expect(result.files).toEqual(["MEMORY.md", "memory/project notes.md", "memory/log/2026-11-29.md"].map((path) => ({
    path, text: `text in ${path}`, hash: "after",
  })));
  expect(result.provenance).toEqual([{
    id: "change-1", path: "memory/project notes.md", actor: "bot", at: 1, via: "turn",
    threadId: "thread", threadTitle: "Planning", kind: "edited", beforeHash: "before", afterHash: "after",
  }]);
  expect(JSON.stringify(result)).not.toContain(overview.workspacePath);
  expect(JSON.stringify(result)).not.toContain(overview.lendingReview.token);
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    "/api/bots/scout/memory",
    "/api/bots/scout/memory/file?path=MEMORY.md",
    "/api/bots/scout/memory/file?path=memory%2Fproject%20notes.md",
    "/api/bots/scout/memory/file?path=memory%2Flog%2F2026-11-29.md",
    "/api/bots/scout/memory/file?path=memory%2Flog%2Fremoved.md",
    "/api/bots/scout/memory/journal?limit=50",
  ]);
});

it("rejects the export when a file read is refused", async () => {
  vi.stubGlobal("fetch", vi.fn(async (input: string) => input.includes("/file")
    ? Response.json({ error: "forbidden" }, { status: 403 })
    : Response.json(overview)));
  await expect(exportMemory("scout", false)).rejects.toThrow("forbidden");
});

it("discards a personal export when the signed-in layer changes", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ botId: "scout--member-first", topics: [], logs: [] }))
    .mockResolvedValueOnce(Response.json({ path: "MEMORY.md", text: "memory", hash: "hash", exists: true }))
    .mockResolvedValueOnce(Response.json({ botId: "scout--member-second" }));
  vi.stubGlobal("fetch", fetch);
  await expect(exportMemory("scout", true)).rejects.toThrow("Couldn't export memory");
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    "/api/bots/scout/memory/mine", "/api/bots/scout/memory/mine/file?path=MEMORY.md", "/api/bots/scout/memory/mine",
  ]);
});

it("stops before reading another file when the panel cancels an export", async () => {
  const controller = new AbortController();
  const fetch = vi.fn(async () => {
    controller.abort();
    return Response.json(overview);
  });
  vi.stubGlobal("fetch", fetch);
  await expect(exportMemory("scout", false, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(fetch).toHaveBeenCalledTimes(1);
});
