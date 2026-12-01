import { readResearchSession, RESEARCH_SESSION_BYTES, ResearchSessionError, researchSessionUpdate, saveResearchSession } from "../research-session.ts";
import { ownerOrAdmin, type RequestAuth } from "../request-auth.ts";
import { PASS, type RouteHandler } from "./table.ts";

const RESEARCH = /^\/api\/bots\/([\w-]{1,128})\/tasks\/([\w-]{1,128})\/research-session$/;

export function createResearchSessionRoutes(canOpen: (auth: RequestAuth, botId: string, threadId: string) => boolean): RouteHandler {
  return async ({ req, res, path, method, auth, json, readBody }) => {
    const match = RESEARCH.exec(path);
    if (!match) return PASS;
    const [, botId, threadId] = match;
    if (!ownerOrAdmin(auth) || !canOpen(auth, botId, threadId)) return json(res, 404, { error: "No such conversation." });
    res.setHeader("Cache-Control", "no-store");
    try {
      if (method === "GET") return json(res, 200, { session: readResearchSession(threadId) });
      if (method === "PUT") {
        const update = researchSessionUpdate.safeParse(await readBody(req, RESEARCH_SESSION_BYTES));
        if (!update.success) return json(res, 400, { error: "Enter a research objective and check the questions and source details." });
        if (!canOpen(auth, botId, threadId)) return json(res, 404, { error: "No such conversation." });
        return json(res, 200, { session: saveResearchSession(threadId, update.data.revision, update.data.plan) });
      }
      return json(res, 405, { error: "Method not allowed." });
    } catch (error) {
      if (!(error instanceof ResearchSessionError)) throw error;
      return json(res, error.status, { error: error.message });
    }
  };
}
