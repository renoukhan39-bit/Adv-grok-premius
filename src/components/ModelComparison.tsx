import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import { useModalDialog } from "@/hooks/use-modal-dialog";
import { comparisonReport, type ComparisonAnswer, type ComparisonReportLane } from "@/lib/comparison-report";
import { downloadFile } from "@/lib/download-file";
import { t } from "@/lib/i18n";
import { MAX_COMPARISON_PROMPT, runComparison, type ComparisonModel, type ComparisonResult } from "@/lib/model-comparison";
import { randomUuid } from "@/lib/random-uuid";
import { relayLink } from "@/lib/relay-server";
import { sendStop, useLiveTurn } from "@/lib/stop-turn";
import { useShowThreads } from "@/lib/thread-preferences";
import { api, openBotThread, type Bot, type Message } from "@/state/store";
import { useLiveRow, useLiveTranscriptLayout } from "@/state/live-reply";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { Layer } from "./Layer";

const noMessages: Message[] = [];

function replyTo(messages: Message[], sendId: string): Message[] {
  const sent = messages.findIndex((message) => message.sendId === sendId);
  if (sent < 0) return noMessages;
  const nextPrompt = messages.findIndex((message, index) => index > sent && message.role === "user");
  return messages.slice(sent + 1, nextPrompt < 0 ? messages.length : nextPrompt);
}

function ReplyText({ threadId, row }: { threadId: string; row: Message }) {
  const { text } = useLiveRow(threadId, row);
  return text ? <p className="whitespace-pre-wrap break-words text-[14px] leading-5 text-ink">{text}</p> : null;
}

function ComparisonReply({ botId, threadId, lane, onAnswer }: {
  botId: string; threadId: string; lane: ComparisonResult; onAnswer(key: string, answer: ComparisonAnswer): void;
}) {
  const [messages, setMessages] = useState<Message[]>(() => lane.receipt?.message ? [lane.receipt.message] : noMessages);
  const [readError, setReadError] = useState("");
  const [stopError, setStopError] = useState("");
  const [stopping, setStopping] = useState(false);
  const [queueCancelled, setQueueCancelled] = useState(false);
  const task = useStoreSelector((state) => state.bots.find((bot) => bot.id === botId)?.tasks?.find((task) => task.threadId === threadId));
  const turnId = useLiveTurn(threadId);
  const replies = useMemo(() => replyTo(messages, lane.sendId), [messages, lane.sendId]);
  const terminal = replies.find((row) => row.turnTerminal);
  const prompt = messages.find((message) => message.sendId === lane.sendId);
  const rows = useLiveTranscriptLayout(threadId, replies, replies);
  const answerRows = rows.filter((row) => row.role === "bot" && row.kind === "text");
  const queueId = !prompt && lane.receipt?.queueId;
  const canStop = !terminal && !queueCancelled && Boolean(queueId || turnId || task?.busy);
  const usage = terminal && task?.usage?.turns === 1 ? task.usage.lastTurn : undefined;
  const elapsedMs = terminal?.turnCompletedAt && prompt ? Math.max(0, terminal.turnCompletedAt - prompt.at) : undefined;
  const input = usage?.input, output = usage?.output, costUsd = usage?.costUsd;

  useEffect(() => {
    if (!terminal && !queueCancelled) return;
    const text = replies.flatMap((row) => row.kind === "text" && row.role === "bot" && row.text?.trim() ? [row.text] : []);
    onAnswer(lane.model.key, {
      status: queueCancelled || terminal?.stoppedBy ? "cancelled" : text.length ? "answered" : "no-answer",
      replies: text,
      elapsedMs,
      ...(input !== undefined && output !== undefined && { usage: { input, output, costUsd: costUsd ?? undefined } }),
    });
  }, [terminal, queueCancelled, replies, lane.model.key, elapsedMs, input, output, costUsd, onAnswer]);

  useEffect(() => {
    if (!lane.receipt || terminal || queueCancelled) return;
    const controller = new AbortController();
    const deadline = Date.now() + 15 * 60_000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      try {
        const page = await api<{ messages: Message[] }>(`/api/threads/${encodeURIComponent(threadId)}/messages?limit=100`, {
          background: true, timeoutMs: 10_000, signal: controller.signal,
        });
        if (!Array.isArray(page.messages)) throw new Error(t("compare.readFailed"));
        if (!controller.signal.aborted) { setMessages(page.messages); setReadError(""); }
      } catch (error) {
        if (!controller.signal.aborted) setReadError(error instanceof Error ? error.message : String(error));
      } finally {
        if (!controller.signal.aborted && Date.now() < deadline) timer = setTimeout(() => void read(), 2000);
      }
    };
    void read();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [lane.receipt, terminal, queueCancelled, threadId]);

  const stop = async () => {
    setStopError("");
    if (!queueId) {
      sendStop(api, { type: "interrupt", botId, threadId }, (error) => setStopError(String(error)));
      return;
    }
    setStopping(true);
    try {
      await api(`/api/bots/${encodeURIComponent(botId)}/queue/${encodeURIComponent(queueId)}`, {
        method: "DELETE", body: JSON.stringify({ threadId }), timeoutMs: 10_000,
      });
      setQueueCancelled(true);
    } catch (error) {
      setStopError(error instanceof Error ? error.message : String(error));
    } finally {
      setStopping(false);
    }
  };

  return (
    <>
      {(lane.error || readError || stopError) && <p role="status" className="break-words text-[13px] text-danger">{lane.error || readError || stopError}</p>}
      {answerRows.map((row) => <ReplyText key={row.id} row={row} threadId={threadId} />)}
      {!answerRows.length && !lane.error && <p role="status" className="text-[13px] text-ink-secondary">
        {t(queueCancelled ? "compare.cancelled" : terminal ? "compare.noAnswer" : !lane.receipt ? "compare.notSent" : queueId ? "compare.queued" : "compare.awaiting")}
      </p>}
      {(usage || elapsedMs !== undefined) && <p className="text-[12px] tabular-nums text-ink-secondary">
        {[
          elapsedMs !== undefined && t("compare.elapsed", { seconds: (elapsedMs / 1000).toFixed(1) }),
          usage && t("compare.tokens", { input: usage.input, output: usage.output }),
          usage?.costUsd != null && t("compare.estimated", { cost: usage.costUsd.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 6 }) }),
        ].filter(Boolean).join(" · ")}
      </p>}
      {canStop && <button type="button" className="ui-button" disabled={stopping} onClick={() => void stop()}>{t("compare.stop")}</button>}
    </>
  );
}

export function ModelComparison({ bot, models, onClose }: { bot: Bot; models: ComparisonModel[]; onClose: () => void }) {
  const [firstKey, setFirstKey] = useState("");
  const [secondKey, setSecondKey] = useState("");
  const [prompt, setPrompt] = useState("");
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<ComparisonResult[] | null>(null);
  const [error, setError] = useState("");
  const [answers, setAnswers] = useState<Record<string, ComparisonAnswer>>({});
  const [preferred, setPreferred] = useState<string | null>(null);
  const [exportError, setExportError] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const runRequest = useRef<AbortController | null>(null);
  const connection = useRef(relayLink());
  const titleId = useId();
  const descriptionId = useId();
  const dispatch = useStoreDispatch();
  const showThreads = useShowThreads();
  useModalDialog(dialog, onClose);
  useEffect(() => () => runRequest.current?.abort(), []);
  const first = models.find((model) => model.key === firstKey);
  const second = models.find((model) => model.key === secondKey);
  const ready = Boolean(first && second && first !== second && prompt.trim());
  const recordAnswer = useCallback((key: string, answer: ComparisonAnswer) => {
    setAnswers((current) => ({ ...current, [key]: answer }));
  }, []);
  const reportLanes = results?.map((lane): ComparisonReportLane | null => {
    const answer = answers[lane.model.key];
    if (!answer && lane.receipt) return null;
    return {
      key: lane.model.key, label: lane.model.label, selection: lane.model.selection, threadId: lane.threadId,
      ...(answer ?? { replies: [], status: lane.error ? "unconfirmed" : "unsent" }),
    };
  });

  const download = () => {
    if (!reportLanes || reportLanes.some((lane) => lane === null)) return;
    try {
      if (connection.current !== relayLink()) throw new Error(t("compare.exportFailed"));
      const report = comparisonReport(prompt.trim(), reportLanes.filter((lane) => lane !== null), preferred);
      downloadFile("model-comparison.json", new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
      setExportError(false);
    } catch {
      setExportError(true);
    }
  };

  const run = async () => {
    if (runRequest.current || !first || !second || !ready) return;
    const request = new AbortController();
    runRequest.current = request;
    setRunning(true);
    try {
      const lane = (model: ComparisonModel) => ({ model, sendId: randomUuid(), title: t("compare.threadTitle", { model: model.label }) });
      const results = await runComparison(api, bot.id, [lane(first), lane(second)], prompt.trim(), request.signal);
      if (!request.signal.aborted) setResults(results);
    } catch (refused) {
      if (!request.signal.aborted) setError(refused instanceof Error ? refused.message : String(refused));
    } finally {
      if (!request.signal.aborted) setRunning(false);
    }
  };
  const optionSelect = (value: string, exclude: string, onChange: (key: string) => void, label: string) => (
    <label className="flex min-w-0 flex-col gap-1 text-[13px] text-ink">
      {label}
      <select value={value} disabled={running} onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-lg border border-hairline bg-inset p-2 text-ink focus-visible:outline-2 focus-visible:outline-focus">
        <option value="">{t("compare.choose")}</option>
        {models.map((model) => <option key={model.key} value={model.key} disabled={model.key === exclude}>{model.label}</option>)}
      </select>
    </label>
  );

  return (
    <Layer modal>
      <div className="ui-scrim fixed inset-0 z-50 grid place-items-center p-4" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
        <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId}
          className="ui-modal max-h-[90dvh] w-full max-w-[820px] overflow-y-auto p-4 text-ink">
          <div className="flex items-center justify-between gap-3">
            <h2 id={titleId} className="text-[20px] font-semibold tracking-[-0.01em]">{t("compare.title")}</h2>
            <button type="button" className="ui-icon-button size-8" aria-label={t("common.close")} onClick={onClose}><X size={16} aria-hidden="true" /></button>
          </div>
          <p id={descriptionId} className="my-3 text-[13px] leading-[18px] text-ink-secondary">
            {t(results ? "compare.saved" : "compare.disclosure", { bot: bot.name })}
          </p>
          {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
          {results ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                {results.map((lane) => (
                  <section key={lane.model.key} className="flex min-w-0 flex-col items-start gap-2 rounded-xl border border-hairline bg-card p-3">
                    <h3 className="w-full truncate text-[14px] font-semibold" title={lane.model.label}>{lane.model.label}</h3>
                    {lane.threadId ? <ComparisonReply botId={bot.id} threadId={lane.threadId} lane={lane} onAnswer={recordAnswer} />
                      : <p role="status" className="break-words text-[13px] text-danger">{lane.error}</p>}
                    {answers[lane.model.key]?.status === "answered" && <button type="button" className="ui-button"
                      aria-pressed={preferred === lane.model.key} onClick={() => setPreferred((key) => key === lane.model.key ? null : lane.model.key)}>
                      {t(preferred === lane.model.key ? "compare.preferred" : "compare.prefer")}
                    </button>}
                    {lane.threadId && <button type="button" className="ui-button" onClick={() => {
                      openBotThread(dispatch, bot, lane.threadId!, showThreads);
                      onClose();
                    }}>{t("compare.openConversation")}</button>}
                  </section>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {exportError && <p role="alert" className="text-[13px] text-danger">{t("compare.exportFailed")}</p>}
                <button type="button" className="ui-button" disabled={reportLanes?.some((lane) => lane === null)} onClick={download}>
                  <Download size={14} aria-hidden="true" />{t("compare.export")}
                </button>
              </div>
            </div>
          ) : (
            <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void run(); }}>
              <div className="grid gap-3 sm:grid-cols-2">
                {optionSelect(firstKey, secondKey, setFirstKey, t("compare.firstModel"))}
                {optionSelect(secondKey, firstKey, setSecondKey, t("compare.secondModel"))}
              </div>
              <label className="flex flex-col gap-1 text-[13px]">
                {t("compare.prompt")}
                <textarea value={prompt} disabled={running} maxLength={MAX_COMPARISON_PROMPT} rows={4}
                  onChange={(event) => setPrompt(event.target.value)}
                  className="resize-y rounded-lg border border-hairline bg-inset p-2 text-[14px] leading-5 focus-visible:outline-2 focus-visible:outline-focus" />
              </label>
              <button type="submit" disabled={!ready || running || Boolean(error)} className="ui-button ui-button-primary self-end">
                {t(running ? "compare.preparing" : "compare.send")}
              </button>
            </form>
          )}
        </div>
      </div>
    </Layer>
  );
}
