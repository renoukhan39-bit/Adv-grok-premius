import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Download, Plus, X } from "lucide-react";

import {
  RESEARCH_SESSION_LIMITS as LIMIT, researchSourceUrl, type ResearchPlan, type ResearchSession as SavedSession, type ResearchSource,
} from "../../shared/research-session";
import { downloadFile } from "@/lib/download-file";
import { appendComposerDraft } from "@/lib/drafts";
import { t } from "@/lib/i18n";
import { relayLink } from "@/lib/relay-server";
import { randomUuid } from "@/lib/random-uuid";
import { useModalDialog } from "@/hooks/use-modal-dialog";
import { api, ApiError, type AppState } from "@/state/store";
import { useStoreRef } from "@/state/store-ref";
import { useStoreSelector } from "@/state/store-select";
import { Layer } from "./Layer";

type Form = Omit<ResearchPlan, "questions"> & { questions: string };
const FIELD = "w-full rounded-lg border border-hairline bg-inset p-2 text-ink focus-visible:outline-2 focus-visible:outline-focus";
const LABEL = "flex min-w-0 flex-col gap-1 text-[13px] text-ink";

function fromSession(session: SavedSession | null): Form {
  return session ? { ...session.plan, questions: session.plan.questions.join("\n") } : { objective: "", questions: "", sources: [] };
}

function activeDraft(state: AppState, botId: string, threadId: string): string | null {
  if (state.activeView !== "chat" || state.selectedId !== botId || state.newChat) return null;
  const bot = state.bots.find((candidate) => candidate.id === botId);
  return bot && bot.yourAccess !== "view" && bot.threadId === threadId ? `bot:${botId}:${threadId}` : null;
}

function SourceFields({ source, index, onChange, onRemove }: {
  source: ResearchSource;
  index: number;
  onChange(value: ResearchSource): void;
  onRemove(): void;
}) {
  const url = researchSourceUrl(source.url.trim());
  return (
    <fieldset className="flex min-w-0 flex-col gap-2 rounded-xl border border-hairline p-3">
      <legend className="px-1 text-[13px] font-medium">{t("researchSession.source", { count: index + 1 })}</legend>
      <label className={LABEL}>{t("researchSession.sourceTitle")}
        <input className={FIELD} required maxLength={LIMIT.title} value={source.title} onChange={(event) => onChange({ ...source, title: event.target.value })} />
      </label>
      <label className={LABEL}>{t("researchSession.sourceUrl")}
        <input className={FIELD} required type="url" maxLength={LIMIT.url} value={source.url} onChange={(event) => onChange({ ...source, url: event.target.value })} />
      </label>
      <label className={LABEL}>{t("researchSession.notes")}
        <textarea className={FIELD} rows={2} maxLength={LIMIT.notes} value={source.notes} onChange={(event) => onChange({ ...source, notes: event.target.value })} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex flex-1 items-center gap-2 text-[13px]">
          <input type="checkbox" checked={source.reviewed} onChange={(event) => onChange({ ...source, reviewed: event.target.checked })} />
          {t("researchSession.reviewed")}
        </label>
        {url && <a className="ui-button ui-button-sm" href={url} target="_blank" rel="noreferrer noopener">{t("researchSession.openSource")}</a>}
        <button type="button" className="ui-button ui-button-sm" onClick={onRemove}>{t("researchSession.removeSource")}</button>
      </div>
    </fieldset>
  );
}

export function ResearchSession({ botId, threadId, onClose }: { botId: string; threadId: string; onClose(): void }) {
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const running = useRef<AbortController | null>(null);
  const connection = useRef(relayLink()).current;
  const store = useStoreRef();
  const draft = useStoreSelector((state) => activeDraft(state, botId, threadId));
  const path = `/api/bots/${encodeURIComponent(botId)}/tasks/${encodeURIComponent(threadId)}/research-session`;
  const [form, setForm] = useState<Form | null>(null);
  const [session, setSession] = useState<SavedSession | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reloadNeeded, setReloadNeeded] = useState(false);
  const [saved, setSaved] = useState(false);
  useModalDialog(dialog, onClose);

  const request = useCallback(async (update?: ResearchPlan, revision = 0) => {
    if (running.current || connection !== relayLink()) return;
    const controller = new AbortController();
    running.current = controller;
    setPending(true);
    setError("");
    setSaved(false);
    try {
      const response = await api<{ session: SavedSession | null }>(path, {
        signal: controller.signal,
        ...(update ? { method: "PUT", body: JSON.stringify({ revision, plan: update }) } : {}),
      });
      if (controller.signal.aborted || relayLink() !== connection) return;
      setSession(response.session);
      setForm(fromSession(response.session));
      setReloadNeeded(false);
      setSaved(Boolean(update));
    } catch (cause) {
      if (controller.signal.aborted || relayLink() !== connection) return;
      const status = cause instanceof ApiError ? cause.status : 0;
      if (status === 409 && update) setReloadNeeded(true);
      setError(t(status === 404 ? "researchSession.unavailable" : status === 409 && update
        ? "researchSession.conflict" : update ? "researchSession.saveFailed" : "researchSession.loadFailed"));
    } finally {
      if (running.current === controller) {
        running.current = null;
        setPending(false);
      }
    }
  }, [connection, path]);

  useEffect(() => {
    void request();
    return () => { running.current?.abort(); running.current = null; };
  }, [request]);

  const edit = (value: Form) => { setForm(value); setSaved(false); };
  const questions = form?.questions.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) ?? [];
  const valid = !!form?.objective.trim() && questions.length <= LIMIT.questions && questions.every((line) => line.length <= LIMIT.question)
    && form.sources.every((source) => source.title.trim() && researchSourceUrl(source.url.trim()));
  const view = relayLink() === connection;
  const baseline = fromSession(session);
  const changed = form !== null && (form.objective !== baseline.objective || form.questions !== baseline.questions
    || JSON.stringify(form.sources) !== JSON.stringify(baseline.sources));
  const addToDraft = () => {
    if (!session || changed || !draft || draft !== activeDraft(store.state(), botId, threadId) || relayLink() !== connection) {
      setError(t("researchSession.unavailable"));
      return;
    }
    const { objective, questions: savedQuestions } = session.plan;
    appendComposerDraft(draft, [t("researchSession.title"), objective, ...savedQuestions.map((question) => `- ${question}`)].join("\n"));
    onClose();
  };
  const exportReport = () => {
    if (!session || changed || relayLink() !== connection) return;
    try {
      downloadFile(`research-${threadId}.json`, new Blob([JSON.stringify({ version: 1, ...session }, null, 2)], { type: "application/json" }));
    } catch {
      setError(t("researchSession.exportFailed"));
    }
  };
  return (
    <Layer modal>
      <div className="ui-scrim fixed inset-0 z-50 grid place-items-center p-4" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
        <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
          className="ui-modal max-h-[90dvh] w-full max-w-[620px] overflow-y-auto p-4 text-ink">
          <div className="flex items-center justify-between gap-3">
            <h2 id={titleId} className="text-[20px] font-semibold tracking-[-0.01em]">{t("researchSession.title")}</h2>
            <button type="button" className="ui-icon-button size-8" aria-label={t("common.close")} onClick={onClose}><X size={16} aria-hidden="true" /></button>
          </div>
          {!view ? <p role="alert" className="mt-3 text-[13px] text-danger">{t("researchSession.unavailable")}</p> : <>
            {error && <p role="alert" className="my-2 text-[13px] text-danger">{error}</p>}
            {pending && <p role="status" className="my-2 text-[13px] text-ink-secondary">{t("researchSession.working")}</p>}
            {saved && <p role="status" className="my-2 text-[13px] text-ink-secondary">{t("researchSession.saved")}</p>}
            {(!form || reloadNeeded) && !pending && <button type="button" className="ui-button my-2" onClick={() => void request()}>{t("researchSession.reload")}</button>}
            {form && <form className="mt-3 flex flex-col gap-3" onSubmit={(event) => {
              event.preventDefault();
              if (valid && changed && !pending && !reloadNeeded) void request({ ...form, questions }, session?.revision ?? 0);
            }}>
              <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3">
                <label className={LABEL}>{t("researchSession.objective")}
                  <textarea required dir="auto" className={FIELD} rows={2} maxLength={LIMIT.objective} value={form.objective} onChange={(event) => edit({ ...form, objective: event.target.value })} />
                </label>
                <label className={LABEL}>{t("researchSession.questions")}
                  <textarea dir="auto" className={FIELD} rows={3} maxLength={LIMIT.questions * (LIMIT.question + 1)}
                    value={form.questions} onChange={(event) => edit({ ...form, questions: event.target.value })} />
                </label>
                {form.sources.map((source, index) => <SourceFields key={source.id} source={source} index={index}
                  onChange={(value) => edit({ ...form, sources: form.sources.map((item) => item.id === value.id ? value : item) })}
                  onRemove={() => edit({ ...form, sources: form.sources.filter((item) => item.id !== source.id) })} />)}
                <button type="button" className="ui-button self-start" disabled={form.sources.length >= LIMIT.sources}
                  onClick={() => edit({ ...form, sources: [...form.sources, { id: randomUuid(), title: "", url: "", notes: "", reviewed: false }] })}>
                  <Plus size={15} aria-hidden="true" />{t("researchSession.addSource")}
                </button>
              </fieldset>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className="ui-button" disabled={!session || changed || pending || reloadNeeded} onClick={exportReport}>
                  <Download size={15} aria-hidden="true" />{t("researchSession.export")}
                </button>
                <button type="button" className="ui-button" disabled={!draft || !session || changed || pending || reloadNeeded} onClick={addToDraft}>{t("researchSession.addDraft")}</button>
                <button type="submit" className="ui-button ui-button-primary" disabled={!valid || !changed || pending || reloadNeeded}>{t("common.save")}</button>
              </div>
            </form>}
          </>}
        </div>
      </div>
    </Layer>
  );
}
