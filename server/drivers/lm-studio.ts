import { lmStudioV1Catalog } from "./local-inject.ts";
import { isContextName } from "./ollama-context.ts";

type ModelRow = Record<string, unknown> & { id: string };
type Catalog = { state: "connected"; models: ModelRow[] } | { state: "auth" | "unavailable" };

function nativeCatalogUrl(baseUrl: string): string | null {
  const url = new URL(baseUrl);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || url.pathname !== "/v1") return null;
  return `${url.origin}/api/v1/models`;
}

export async function discoverLmStudio(baseUrl: string, key: string, timeoutMs = 8_000): Promise<Catalog> {
  try {
    const nativeUrl = nativeCatalogUrl(baseUrl);
    const signal = AbortSignal.timeout(timeoutMs);
    const read = async (url: string) => {
      try {
        const response = await fetch(url, { headers: { authorization: `Bearer ${key}` }, redirect: "error", signal });
        if (response.ok) return { auth: false, body: await response.json() as unknown };
        void response.body?.cancel().catch(() => {});
        return { auth: response.status === 401 || response.status === 403 };
      } catch {
        return { auth: false };
      }
    };
    const native = nativeUrl ? await read(nativeUrl) : null;
    const catalog = lmStudioV1Catalog(native?.body);
    if (catalog) {
      return { state: "connected", models: [...new Set(catalog.ids)].map((id) => ({
        id, context_length: catalog.windows.get(id),
      })) };
    }

    const compat = await read(`${baseUrl}/models`);
    const rows = Array.isArray(compat.body) ? compat.body : (compat.body as { data?: unknown } | null)?.data;
    if (!Array.isArray(rows)) return { state: native?.auth || compat.auth ? "auth" : "unavailable" };
    const models = new Map<string, ModelRow>();
    for (const row of rows) {
      if (!row || typeof row !== "object" || typeof row.id !== "string" || !row.id.trim() || row.type === "embedding" || isContextName(row.id) || models.has(row.id)) continue;
      models.set(row.id, row as ModelRow);
    }
    return { state: "connected", models: [...models.values()] };
  } catch {
    return { state: "unavailable" };
  }
}
