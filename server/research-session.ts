import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

import { RESEARCH_SESSION_LIMITS as LIMIT, researchSourceUrl, type ResearchPlan, type ResearchSession } from "../shared/research-session.ts";
import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";

const DIRECTORY = join(DATA_DIR, "research-sessions");
export const RESEARCH_SESSION_BYTES = 256 * 1024;
const key = /^[\w-]{1,128}$/;
const revision = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1);
const clean = (max: number, required = false) => z.string().trim().min(required ? 1 : 0).max(max)
  .refine((text) => !/[\0\p{Surrogate}]/u.test(text));
const planSchema = z.object({
  objective: clean(LIMIT.objective, true),
  questions: z.array(clean(LIMIT.question, true)).max(LIMIT.questions),
  sources: z.array(z.object({
    id: z.uuid(),
    title: clean(LIMIT.title, true),
    url: clean(LIMIT.url, true).refine((url) => researchSourceUrl(url) !== null),
    notes: clean(LIMIT.notes),
    reviewed: z.boolean(),
  }).strict()).max(LIMIT.sources).refine((sources) => new Set(sources.map(({ id }) => id)).size === sources.length),
}).strict();
const stored = z.object({
  format: z.literal(1), revision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER), updatedAt: z.number().int().nonnegative(), plan: planSchema,
}).strict();
export const researchSessionUpdate = z.object({ revision, plan: planSchema }).strict();

export class ResearchSessionError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const unreadable = () => new ResearchSessionError(409, "This conversation's research plan cannot be read.");
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

function sessionFile(threadId: string): string {
  if (!key.test(threadId)) throw new ResearchSessionError(404, "No such conversation.");
  try {
    if (!lstatSync(DIRECTORY).isDirectory()) throw unreadable();
  } catch (error) {
    if (!missing(error)) throw error;
  }
  return join(DIRECTORY, `${threadId}.json`);
}

export function readResearchSession(threadId: string): ResearchSession | null {
  const file = sessionFile(threadId);
  let descriptor: number | undefined;
  try {
    if (!lstatSync(file).isFile()) throw unreadable();
    descriptor = openSync(file, constants.O_RDONLY | (process.platform === "win32" ? 0 : constants.O_NOFOLLOW | constants.O_NONBLOCK));
    const stat = fstatSync(descriptor);
    if (!stat.isFile() || stat.size > RESEARCH_SESSION_BYTES) throw unreadable();
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(descriptor, bytes, offset, bytes.length - offset, null);
      if (!count) break;
      offset += count;
    }
    const parsed = stored.safeParse(JSON.parse(bytes.subarray(0, offset).toString("utf8")));
    if (!parsed.success) throw unreadable();
    const { revision: savedRevision, updatedAt, plan } = parsed.data;
    return { revision: savedRevision, updatedAt, plan };
  } catch (error) {
    if (missing(error)) return null;
    if (error instanceof SyntaxError) throw unreadable();
    throw error;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

export function saveResearchSession(threadId: string, expected: number, plan: ResearchPlan): ResearchSession {
  const current = readResearchSession(threadId);
  if ((current?.revision ?? 0) !== expected) {
    throw new ResearchSessionError(409, "The research plan changed. Reload it before saving again.");
  }
  const next = { revision: expected + 1, updatedAt: Date.now(), plan };
  const payload = JSON.stringify({ format: 1, ...next });
  if (Buffer.byteLength(payload) > RESEARCH_SESSION_BYTES) throw new ResearchSessionError(413, "The research plan is too large.");
  mkdirSync(DIRECTORY, { recursive: true, mode: 0o700 });
  writeFileAtomic(sessionFile(threadId), payload, { mode: 0o600 });
  return next;
}

export function removeResearchSession(threadId: string): void {
  try {
    unlinkSync(sessionFile(threadId));
  } catch (error) {
    if (!missing(error)) console.warn("[research] could not remove this conversation's saved plan");
  }
}
