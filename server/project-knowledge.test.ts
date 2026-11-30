import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";

import { KNOWLEDGE_FILE_BYTES } from "../shared/project-knowledge.ts";
import { launchRestartableServer, type RestartableServer } from "./testing/restartable-server.ts";

let fixture: RestartableServer;
let botId: string;
let projectId: string;
let siblingId: string;
let secondProjectId: string;
let clientToken: string;
let path: string;

async function call<T = Record<string, unknown>>(method: string, route: string, body?: unknown, token?: string) {
  const response = await fetch(`${fixture.url}${route}`, {
    method,
    headers: { "content-type": "application/json", origin: fixture.url, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, cache: response.headers.get("cache-control"), body: await response.json() as T };
}

beforeAll(async () => {
  fixture = await launchRestartableServer();
  const created = await call<{ bot: { id: string } }>("POST", "/api/bots", { name: "Research fixture" });
  expect(created.status).toBe(201);
  botId = created.body.bot.id;
  siblingId = (await call<{ bot: { id: string } }>("POST", "/api/bots", { name: "Separate bot" })).body.bot.id;
  const folder = async (name: string) => (await call<{ project: { id: string } }>("POST", `/api/bots/${botId}/projects`, { name })).body.project.id;
  projectId = await folder("Private research");
  secondProjectId = await folder("Different subject");
  path = `/api/bots/${botId}/projects/${projectId}/knowledge`;
  const pairing = await call<{ code: string }>("POST", "/api/auth/pairing", { scopes: ["client"] });
  const paired = await call<{ token: string }>("POST", "/api/auth/pair", { code: pairing.body.code, label: "Chat-only fixture" });
  expect(paired.status).toBe(200);
  clientToken = paired.body.token;
}, 45_000);
afterAll(async () => fixture?.close());

it("stores only the chosen UTF-8 file in its folder and returns line-range source passages", async () => {
  const document = { name: "Ledger.csv", text: "day,total\r\nMonday,1\r\nTuesday,950 🧪\r\n" };
  const created = await call<{ document: { id: string }; duplicate: boolean }>("POST", path, document);
  expect(created.status).toBe(201);
  expect(created.body).toMatchObject({ document: { name: "Ledger.csv", bytes: Buffer.byteLength(document.text) }, duplicate: false });
  const duplicate = await call("POST", path, { ...document, name: "Repeated.csv" });
  expect(duplicate).toMatchObject({ status: 200, body: { documents: [{ name: "Ledger.csv" }], duplicate: true } });
  expect(duplicate.body).not.toHaveProperty("text");
  const hit = await call("GET", `${path}?q=tUeSdAy+950`);
  expect(hit).toMatchObject({ status: 200, cache: "no-store", body: { passages: [
    { documentId: created.body.document.id, firstLine: 1, lastLine: 3, name: "Ledger.csv", text: expect.stringContaining("Tuesday,950") },
  ] } });
  expect(await call("GET", `${path}?q=9500`)).toMatchObject({ status: 200, body: { passages: [] } });
  const file = join(fixture.dataDir, "bots", botId, `knowledge-${projectId}.json`);
  expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({ version: 1, documents: [document] });
  expect(await call("GET", `/api/bots/${botId}/projects/${secondProjectId}/knowledge?q=Tuesday`))
    .toMatchObject({ status: 200, body: { passages: [] } });
  expect((await call("GET", `/api/bots/${siblingId}/projects/${projectId}/knowledge?q=Tuesday`)).status).toBe(404);
  for (const request of [
    call("GET", `${path}?q=Tuesday`, undefined, clientToken),
    call("POST", path, document, clientToken),
    call("DELETE", `${path}/${created.body.document.id}`, undefined, clientToken),
  ]) {
    const refusal = await request;
    expect([403, 404]).toContain(refusal.status);
    expect(refusal.body).not.toHaveProperty("passages");
    expect(JSON.stringify(refusal.body)).not.toContain("Tuesday");
  }
});

it("can search the same folder after a server restart", async () => {
  await fixture.stop();
  await fixture.start();
  expect(await call("GET", `${path}?q=Tuesday`)).toMatchObject({
    status: 200,
    body: { passages: [{ name: "Ledger.csv", firstLine: 1, lastLine: 3, text: expect.stringContaining("Tuesday,950") }] },
  });
}, 45_000);

it("refuses path-like names, binary content, and files over the byte cap", async () => {
  for (const body of [
    { name: "../../secrets.txt", text: "public" },
    { name: "c:\\private.md", text: "public" },
    { name: "binary.txt", text: "binary\0content" },
    { name: "malformed.txt", text: String.fromCharCode(0xd800) },
    { name: ".secrets.txt", text: "secret" },
    { name: "wrong.pdf", text: "something" },
    { name: "blank.txt", text: "   " },
  ]) expect((await call("POST", path, body)).status).toBe(400);
  expect((await call("POST", path, { name: "oversize.txt", text: "é".repeat(KNOWLEDGE_FILE_BYTES) })).status).toBe(413);
});

it("reindexes changed files, removes selected documents, and clears deleted folders", async () => {
  const upload = async (text: string) => call<{ document: { id: string } }>("POST", path, { name: "Ledger.csv", text });
  const replaced = await upload("Tuesday,951");
  expect(replaced.status).toBe(201);
  expect(await call("GET", `${path}?q=950`)).toMatchObject({ body: { passages: [] } });
  expect(await call("GET", `${path}?q=951`)).toMatchObject({ body: { passages: [{ text: "Tuesday,951\n", firstLine: 1, lastLine: 1 }] } });
  expect(await call("DELETE", `${path}/${replaced.body.document.id}`)).toMatchObject({ status: 200, body: { documents: [] } });
  expect((await upload("Final archive")).status).toBe(201);
  const file = join(fixture.dataDir, "bots", botId, `knowledge-${projectId}.json`);
  await writeFile(file, "corrupt", { mode: 0o600 });
  expect((await call("GET", path)).status).toBe(409);
  expect((await upload("Preserve broken index")).status).toBe(409);
  expect(await readFile(file, "utf8")).toBe("corrupt");
  expect((await call("DELETE", `/api/bots/${botId}/projects/${projectId}`)).status).toBe(200);
  expect((await call("GET", path)).status).toBe(404);
  await expect(readFile(file, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
});
