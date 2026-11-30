import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";

import {
  KNOWLEDGE_DOCUMENTS, KNOWLEDGE_FILE_BYTES, KNOWLEDGE_PROJECT_BYTES,
  knowledgeFileName, type KnowledgeDocument, type KnowledgePassage,
} from "../shared/project-knowledge.ts";
import { writeFileAtomic } from "./atomic.ts";
import { botFolder, BOTS_DIR } from "./bot-folder.ts";

const FORMAT_VERSION = 1;
const PASSAGE_CHARS = 1200;
const MAX_RESULTS = 8;
const MAX_INDEX_BYTES = 6 * KNOWLEDGE_PROJECT_BYTES + 16 * 1024;
const INDEX_ID = /^[a-f\d]{64}$/;
const DISK_ID = /^[\w-]+$/;
const textLimit = z.string().min(1).max(KNOWLEDGE_FILE_BYTES);
export const knowledgeUpload = z.object({
  name: z.string().refine(knowledgeFileName),
  text: textLimit,
}).strict();
const storedDocument = knowledgeUpload.extend({
  id: z.string().regex(INDEX_ID),
  bytes: z.number().int().min(1).max(KNOWLEDGE_FILE_BYTES),
  updatedAt: z.number().int().nonnegative(),
});
const indexSchema = z.object({
  version: z.literal(FORMAT_VERSION),
  documents: z.array(storedDocument).max(KNOWLEDGE_DOCUMENTS),
}).strict();
type StoredDocument = z.infer<typeof storedDocument>;

export class KnowledgeError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function missing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

function directory(path: string): void {
  try {
    if (!lstatSync(path).isDirectory()) throw new KnowledgeError(409, "The folder's knowledge location is unavailable.");
  } catch (error) {
    if (!missing(error)) throw error;
  }
}

function filename(botId: string, projectId: string): string {
  if (!DISK_ID.test(botId) || !DISK_ID.test(projectId)) throw new KnowledgeError(400, "Invalid folder reference.");
  directory(BOTS_DIR);
  directory(botFolder(botId));
  return join(botFolder(botId), `knowledge-${projectId}.json`);
}

function readIndex(file: string): StoredDocument[] {
  let fd: number | undefined;
  try {
    if (!lstatSync(file).isFile()) throw new KnowledgeError(409, "The folder's knowledge index is unreadable.");
    fd = openSync(file, constants.O_RDONLY | (process.platform === "win32" ? 0 : constants.O_NOFOLLOW | constants.O_NONBLOCK));
    const info = fstatSync(fd);
    if (!info.isFile() || info.size > MAX_INDEX_BYTES) throw new KnowledgeError(409, "The folder's knowledge index is unreadable.");
    const bytes = Buffer.alloc(info.size);
    let read = 0;
    while (read < bytes.length) {
      const count = readSync(fd, bytes, read, bytes.length - read, null);
      if (!count) break;
      read += count;
    }
    const parsed = indexSchema.safeParse(JSON.parse(bytes.subarray(0, read).toString("utf8")));
    if (parsed.success && parsed.data.documents.every((document) => Buffer.byteLength(document.text) === document.bytes) &&
      parsed.data.documents.reduce((total, document) => total + document.bytes, 0) <= KNOWLEDGE_PROJECT_BYTES) {
      return parsed.data.documents;
    }
    throw new KnowledgeError(409, "The folder's knowledge index is unreadable.");
  } catch (error) {
    if (missing(error)) return [];
    if (error instanceof SyntaxError) throw new KnowledgeError(409, "The folder's knowledge index is unreadable.");
    throw error;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function saveIndex(file: string, documents: StoredDocument[]): void {
  mkdirSync(BOTS_DIR, { recursive: true, mode: 0o700 });
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileAtomic(file, JSON.stringify({ version: FORMAT_VERSION, documents }), { mode: 0o600 });
}

function metadata({ id, name, bytes, updatedAt }: StoredDocument): KnowledgeDocument {
  return { id, name, bytes, updatedAt };
}

export function listKnowledge(botId: string, projectId: string): KnowledgeDocument[] {
  return readIndex(filename(botId, projectId)).map(metadata);
}

export function writeKnowledge(botId: string, projectId: string, { name, text }: z.infer<typeof knowledgeUpload>) {
  if (!text.trim() || text.includes("\0") || /\p{Surrogate}/u.test(text)) throw new KnowledgeError(400, "Choose a nonempty UTF-8 text file.");
  const bytes = Buffer.byteLength(text);
  if (bytes > KNOWLEDGE_FILE_BYTES) throw new KnowledgeError(413, "The document is over the 128 KiB file limit.");
  const file = filename(botId, projectId);
  const documents = readIndex(file);
  const id = createHash("sha256").update(text, "utf8").digest("hex");
  const sameContent = documents.find((document) => document.id === id);
  if (sameContent) return { document: metadata(sameContent), documents: documents.map(metadata), duplicate: true };
  const retained = documents.filter((document) => document.name !== name);
  if (retained.length >= KNOWLEDGE_DOCUMENTS || retained.reduce((total, document) => total + document.bytes, bytes) > KNOWLEDGE_PROJECT_BYTES) {
    throw new KnowledgeError(413, "This folder's knowledge storage is full. Remove a document and try again.");
  }
  const document = { id, name, text, bytes, updatedAt: Date.now() };
  const updated = [document, ...retained];
  saveIndex(file, updated);
  return { document: metadata(document), documents: updated.map(metadata), duplicate: false };
}

export function deleteKnowledge(botId: string, projectId: string, id: string): KnowledgeDocument[] {
  const file = filename(botId, projectId);
  const current = readIndex(file);
  const next = current.filter((document) => document.id !== id);
  if (next.length < current.length) {
    if (next.length) saveIndex(file, next);
    else rmSync(file, { force: true });
  }
  return next.map(metadata);
}

export function clearProjectKnowledge(botId: string, projectId: string): void {
  rmSync(filename(botId, projectId), { force: true });
}

function terms(text: string): string[] {
  return text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
}

function* passages(text: string): Generator<Pick<KnowledgePassage, "firstLine" | "lastLine" | "text">> {
  let pending = "";
  let firstLine = 1;
  const lines = text.split(/\r\n|\n|\r/);
  if (lines.at(-1) === "") lines.pop();
  for (const [offset, line] of lines.entries()) {
    const number = offset + 1;
    if (pending.length + line.length + 1 > PASSAGE_CHARS && pending) {
      yield { text: pending, firstLine, lastLine: number - 1 };
      pending = "";
    }
    if (line.length > PASSAGE_CHARS) {
      const pieces = line.match(/.{1,1000}(?:\s|$)|.{1,1000}/gsu) ?? [];
      for (const piece of pieces) yield { text: piece, firstLine: number, lastLine: number };
    } else {
      if (!pending) firstLine = number;
      pending += `${line}\n`;
    }
  }
  if (pending.trim()) yield { text: pending, firstLine, lastLine: lines.length };
}

export function searchKnowledge(botId: string, projectId: string, query: string): KnowledgePassage[] {
  const queryTerms = terms(query);
  const wanted = [...new Set(queryTerms)];
  if (!wanted.length) return [];
  const phrase = queryTerms.join(" ");
  const matches: { passage: KnowledgePassage; score: number }[] = [];
  for (const document of readIndex(filename(botId, projectId))) {
    for (const part of passages(document.text)) {
      const found = terms(part.text);
      const vocabulary = new Set(found);
      if (!wanted.every((term) => vocabulary.has(term))) continue;
      const score = ` ${found.join(" ")} `.includes(` ${phrase} `) ? 1 : 0;
      matches.push({ score, passage: { documentId: document.id, name: document.name, ...part } });
    }
  }
  return matches.sort((a, b) => b.score - a.score).slice(0, MAX_RESULTS).map(({ passage }) => passage);
}
