import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";

import type { ResearchPlan } from "../shared/research-session.ts";
import { launchRestartableServer, type RestartableServer } from "./testing/restartable-server.ts";

let fixture: RestartableServer;
let botId: string;
let threadId: string;
let secondThread: string;
let path: string;
let clientToken: string;

async function call<T = Record<string, unknown>>(method: string, route: string, body?: unknown, token?: string) {
  const response = await fetch(`${fixture.url}${route}`, {
    method,
    headers: { "content-type": "application/json", origin: fixture.url, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, cache: response.headers.get("cache-control"), body: await response.json() as T };
}

const plan: ResearchPlan = {
  objective: "Compare municipal water data by year",
  questions: ["Which dates use the same methods?", "Which reports disagree?"],
  sources: [{
    id: "d0266d83-e1b8-42cd-8bc6-f5397696c034", title: "Annual report", url: "https://example.test/archive",
    reviewed: false, notes: "The older report changes its sample between years.",
  }],
};

beforeAll(async () => {
  fixture = await launchRestartableServer();
  const { body: { bot } } = await call<{ bot: { id: string; threadId: string } }>("POST", "/api/bots", { name: "Research notebook fixture" });
  botId = bot.id;
  threadId = bot.threadId;
  const task = await call<{ task: { threadId: string } }>("POST", `/api/bots/${botId}/tasks`, { title: "Sibling chat", select: false });
  expect(task.status).toBe(201);
  secondThread = task.body.task.threadId;
  path = `/api/bots/${botId}/tasks/${threadId}/research-session`;
  const pairing = await call<{ code: string }>("POST", "/api/auth/pairing", { scopes: ["client"] });
  const paired = await call<{ token: string }>("POST", "/api/auth/pair", { code: pairing.body.code, label: "Chat-only fixture" });
  expect(paired.status).toBe(200);
  clientToken = paired.body.token;
}, 45_000);
afterAll(async () => fixture?.close(), 30_000);

it("persists a private plan, scopes every request to a direct conversation, and rejects stale saves", async () => {
  expect(await call("GET", path)).toMatchObject({ status: 200, cache: "no-store", body: { session: null } });
  expect(await call("PUT", path, { revision: 0, plan })).toMatchObject({ status: 200, body: { session: { revision: 1, plan } } });
  expect((await call("GET", `/api/bots/${botId}/tasks/${secondThread}/research-session`)).body).toEqual({ session: null });
  expect((await call("GET", `/api/bots/unknown/tasks/${threadId}/research-session`)).status).toBe(404);
  const writes = await Promise.all(["First edited plan", "Second edited plan"].map((objective) => call("PUT", path, { revision: 1, plan: { ...plan, objective } })));
  expect(writes.map(({ status }) => status).sort()).toEqual([200, 409]);
  const saved = writes.find(({ status }) => status === 200)?.body.session;
  for (const response of [await call("GET", path, undefined, clientToken), await call("PUT", path, { revision: 2, plan }, clientToken)]) {
    expect([403, 404]).toContain(response.status);
    expect(response.body).not.toHaveProperty("session");
  }
  const file = join(fixture.dataDir, "research-sessions", `${threadId}.json`);
  expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({ format: 1, revision: 2 });
  await fixture.stop();
  await fixture.start();
  expect((await call("GET", path)).body).toEqual({ session: saved });
}, 45_000);

it("rejects invalid sources, preserves a damaged plan, and removes it with its conversation", async () => {
  const path = `/api/bots/${botId}/tasks/${secondThread}/research-session`;
  const file = join(fixture.dataDir, "research-sessions", `${secondThread}.json`);
  expect((await call("PUT", path, { revision: 0, plan })).status).toBe(200);
  const source = plan.sources[0]!;
  for (const url of ["javascript:alert(1)", "file:///etc/passwd", "https://secret@example.test/", "https://exam\x00ple.test/"]) {
    expect((await call("PUT", path, { revision: 1, plan: { ...plan, sources: [{ ...source, url }] } })).status).toBe(400);
  }
  expect((await call("PUT", path, { revision: 1, plan: { ...plan, sources: [source, source] } })).status).toBe(400);
  await writeFile(file, "damaged research plan");
  expect((await call("GET", path)).status).toBe(409);
  expect((await call("PUT", path, { revision: 0, plan })).status).toBe(409);
  expect(await readFile(file, "utf8")).toBe("damaged research plan");
  expect((await call("DELETE", `/api/bots/${botId}/tasks/${secondThread}`)).status).toBe(200);
  expect((await call("GET", path)).status).toBe(404);
  await expect(readFile(file)).rejects.toMatchObject({ code: "ENOENT" });
});
