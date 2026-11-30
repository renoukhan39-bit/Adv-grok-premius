import { KNOWLEDGE_FILE_BYTES, KNOWLEDGE_QUERY_MAX } from "../../shared/project-knowledge.ts";
import { deleteKnowledge, KnowledgeError, knowledgeUpload, listKnowledge, searchKnowledge, writeKnowledge } from "../project-knowledge.ts";
import { ownerOrAdmin } from "../request-auth.ts";
import { PASS, type RouteHandler } from "./table.ts";

const KNOWLEDGE = /^\/api\/bots\/([\w-]+)\/projects\/([\w-]+)\/knowledge(?:\/([a-f\d]{64}))?$/;

export function createProjectKnowledgeRoutes(projectExists: (botId: string, projectId: string) => boolean): RouteHandler {
  return async ({ req, res, path, url, method, auth, json, readBody }) => {
    const match = KNOWLEDGE.exec(path);
    if (!match) return PASS;
    const [, botId, projectId, documentId] = match;
    if (!ownerOrAdmin(auth) || !projectExists(botId, projectId)) return json(res, 404, { error: "No such folder." });
    res.setHeader("Cache-Control", "no-store");
    try {
      if (method === "GET" && !documentId) {
        const query = url.searchParams.get("q");
        if (query === null) return json(res, 200, { documents: listKnowledge(botId, projectId) });
        if (!query.trim() || query.length > KNOWLEDGE_QUERY_MAX) return json(res, 400, { error: "Enter a search up to 160 characters." });
        return json(res, 200, { passages: searchKnowledge(botId, projectId, query) });
      }
      if (method === "POST" && !documentId) {
        const parsed = knowledgeUpload.safeParse(await readBody(req, 6 * KNOWLEDGE_FILE_BYTES + 2048));
        if (!parsed.success) return json(res, 400, { error: "Choose a supported UTF-8 file under 128 KiB." });
        if (!projectExists(botId, projectId)) return json(res, 404, { error: "No such folder." });
        const saved = writeKnowledge(botId, projectId, parsed.data);
        return json(res, saved.duplicate ? 200 : 201, saved);
      }
      if (method === "DELETE" && documentId) return json(res, 200, { documents: deleteKnowledge(botId, projectId, documentId) });
      return json(res, 405, { error: "Method not allowed." });
    } catch (error) {
      if (!(error instanceof KnowledgeError)) throw error;
      return json(res, error.status, { error: error.message });
    }
  };
}
