import { useCallback, useEffect, useRef, useState } from "react";
import { FilePlus, Search, X } from "lucide-react";

import {
  KNOWLEDGE_EXTENSIONS, KNOWLEDGE_FILE_BYTES, KNOWLEDGE_QUERY_MAX, knowledgeCitation, knowledgeFileName,
  quotedKnowledgePassage, type KnowledgeDocument, type KnowledgePassage,
} from "../../shared/project-knowledge";
import { appendComposerDraft } from "@/lib/drafts";
import { t } from "@/lib/i18n";
import { useOwnerOrAdmin } from "@/lib/use-owner-or-admin";
import { api, ApiError, type AppState } from "@/state/store";
import { useStoreRef } from "@/state/store-ref";
import { useStoreSelector } from "@/state/store-select";

export function ProjectKnowledge({ botId, projectId, onDraft }: { botId: string; projectId: string; onDraft: () => void }) {
  const owner = useOwnerOrAdmin();
  const cloud = useStoreSelector((state) => state.config?.cloudHome);
  const [open, setOpen] = useState(false);
  if (!owner || cloud) return null;
  return (
    <details className="mt-4 border-t border-hairline pt-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-[13px] font-medium text-ink focus-visible:outline-focus">{t("knowledge.title")}</summary>
      {open && <KnowledgePanel key={`${botId}/${projectId}`} botId={botId} projectId={projectId} onDraft={onDraft} />}
    </details>
  );
}

function draftForProject(state: AppState, botId: string, projectId: string): string | undefined {
  if (state.activeView !== "chat" || state.selectedId !== botId) return undefined;
  const bot = state.bots.find((candidate) => candidate.id === botId && candidate.yourAccess !== "view");
  const thread = bot?.tasks?.find((candidate) => candidate.threadId === bot.threadId);
  return thread?.projectId === projectId ? `bot:${botId}:${thread.threadId}` : undefined;
}

async function readKnowledgeFile(file: File) {
  if (file.size > KNOWLEDGE_FILE_BYTES || !knowledgeFileName(file.name)) throw new Error(t("knowledge.fileLimits"));
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()); }
  catch { throw new Error(t("knowledge.fileLimits")); }
  if (!text.trim() || text.includes("\0")) throw new Error(t("knowledge.fileLimits"));
  return { name: file.name, text };
}

function KnowledgePanel({ botId, projectId, onDraft }: { botId: string; projectId: string; onDraft: () => void }) {
  const path = `/api/bots/${encodeURIComponent(botId)}/projects/${encodeURIComponent(projectId)}/knowledge`;
  const store = useStoreRef();
  const draftId = useStoreSelector((state) => draftForProject(state, botId, projectId));
  const [documents, setDocuments] = useState<KnowledgeDocument[] | null>(null);
  const [query, setQuery] = useState("");
  const [passages, setPassages] = useState<KnowledgePassage[] | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const run = useCallback(async (action: (signal: AbortSignal) => Promise<void>) => {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    setError(null);
    setStatus(null);
    try { await action(controller.signal); }
    catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof ApiError && failure.status === 404
        ? t("knowledge.unavailable") : failure instanceof Error ? failure.message : t("knowledge.error"));
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        setPending(false);
      }
    }
  }, []);

  const refresh = useCallback(() => run(async (signal) => {
    const result = await api<{ documents: KnowledgeDocument[] }>(path, { signal });
    if (!signal.aborted) setDocuments(result.documents);
  }), [path, run]);

  useEffect(() => {
    void refresh();
    return () => { operation.current?.abort(); operation.current = null; };
  }, [refresh]);

  const importFile = (file: File) => run(async (signal) => {
    const body = await readKnowledgeFile(file);
    if (signal.aborted) return;
    const result = await api<{ documents: KnowledgeDocument[]; duplicate: boolean }>(path, { method: "POST", body: JSON.stringify(body), signal });
    if (signal.aborted) return;
    setDocuments(result.documents);
    setPassages(null);
    setStatus(t(result.duplicate ? "knowledge.duplicate" : "knowledge.indexed"));
  });

  const search = () => run(async (signal) => {
    setPassages(null);
    const result = await api<{ passages: KnowledgePassage[] }>(`${path}?q=${encodeURIComponent(query.trim())}`, { signal });
    if (!signal.aborted) setPassages(result.passages);
  });

  const remove = (document: KnowledgeDocument) => run(async (signal) => {
    const result = await api<{ documents: KnowledgeDocument[] }>(`${path}/${encodeURIComponent(document.id)}`, { method: "DELETE", signal });
    if (signal.aborted) return;
    setDocuments(result.documents);
    setPassages(null);
    setStatus(t("knowledge.removed"));
  });

  const addToDraft = (passage: KnowledgePassage) => {
    const target = draftForProject(store.state(), botId, projectId);
    if (!target || target !== draftId) return setError(t("knowledge.openThread"));
    appendComposerDraft(target, quotedKnowledgePassage(passage, t("knowledge.quote")));
    onDraft();
  };

  return (
    <div className="mt-3 space-y-3 text-[13px]" aria-busy={pending || undefined}>
      {documents ? <>
        <input ref={picker} tabIndex={-1} type="file" hidden accept={KNOWLEDGE_EXTENSIONS.join(",")} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void importFile(file);
        }} />
        <button type="button" className="ui-button ui-button-sm" disabled={pending} onClick={() => picker.current?.click()}>
          <FilePlus size={15} aria-hidden="true" />{t("knowledge.import")}
        </button>
        {documents.length ? <>
          <ul aria-label={t("knowledge.documents")} className="divide-y divide-hairline">
            {documents.map((document) => <li key={document.id} className="flex items-center gap-2 py-1.5">
              <bdi className="min-w-0 flex-1 truncate text-ink" title={document.name}>{document.name}</bdi>
              <button type="button" className="ui-icon-button size-8 shrink-0 touch:size-11" aria-label={t("knowledge.remove", { name: document.name })} disabled={pending}
                onClick={() => void remove(document)}><X size={15} aria-hidden="true" /></button>
            </li>)}
          </ul>
          <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (query.trim()) void search(); }}>
            <input aria-label={t("knowledge.search")} placeholder={t("knowledge.search")} value={query} maxLength={KNOWLEDGE_QUERY_MAX}
              disabled={pending} onChange={(event) => { setQuery(event.target.value); setPassages(null); }}
              className="min-w-0 flex-1 rounded-lg border border-hairline bg-inset px-3 py-2 text-ink focus-visible:outline-focus" />
            <button type="submit" aria-label={t("sidebar.search")} className="ui-icon-button size-9" disabled={pending || !query.trim()}>
              <Search size={15} aria-hidden="true" />
            </button>
          </form>
          {passages && (passages.length ? <div className="space-y-2">
            <p className="text-ink-secondary">{t(draftId ? "knowledge.draftHint" : "knowledge.openThread")}</p>
            <ol aria-label={t("knowledge.results")} className="space-y-2">
              {passages.map((passage, index) => <li key={`${passage.documentId}-${index}`} className="space-y-2 rounded-lg border border-hairline bg-inset p-3">
                <bdi className="block break-all font-medium text-ink">{knowledgeCitation(passage)}</bdi>
                <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words text-ink-secondary">{passage.text}</pre>
                {draftId && <button type="button" className="ui-button ui-button-sm" disabled={pending}
                  onClick={() => addToDraft(passage)}>{t("knowledge.addDraft")}</button>}
              </li>)}
            </ol>
          </div> : <p role="status" className="text-ink-secondary">{t("knowledge.noResults")}</p>)}
        </> : <p className="text-ink-secondary">{t("knowledge.empty")}</p>}
      </> : !pending && <button type="button" className="ui-button ui-button-sm" onClick={() => void refresh()}>{t("knowledge.retry")}</button>}
      {pending && <p role="status" className="text-ink-secondary">{t("knowledge.working")}</p>}
      {status && <p role="status" className="text-ink-secondary">{status}</p>}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </div>
  );
}
