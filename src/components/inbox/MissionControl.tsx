import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CircleAlert } from "lucide-react";
import type { TodayLine, TodayReport } from "../../../shared/today";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { relayLink } from "@/lib/relay-server";
import { roomThreadSpeakerId } from "@/lib/room-threads";
import { useShowThreads } from "@/lib/thread-preferences";
import { api } from "@/state/api";
import { closeInbox } from "@/state/inbox";
import { sameJson } from "@/state/same-json";
import { openThread, type AppState, type Task } from "@/state/store";
import { useStoreRef } from "@/state/store-ref";
import { useStoreSelector } from "@/state/store-select";
import {
  AttentionThreadRows, attentionJumpAction, crossBotAttentionThreads, runningRoutineRuns,
  type AttentionThread, type OpenThread,
} from "../SidebarBotActivity";
import { isArchived, threadUpdatedLabel } from "../SidebarThreadRow";

const DAY_MS = 24 * 60 * 60_000;
const RESULT_LIMIT = 20;
const smallButton = "rounded-md px-2 py-1.5 text-[13px] text-ink-secondary hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50";

function handoffActive(task: Task): boolean {
  return task.handoff?.state === "claimed" || task.handoff?.state === "working" || task.handoff?.state === "waiting";
}

function working(task: AttentionThread["task"]): boolean {
  return task.busy === true || task.activity === "working" || task.activity === "waiting-on-you"
    || task.waitingForTeammates === true || task.queued || handoffActive(task);
}

function missionState({ bots, groups, pendingQueued }: Pick<AppState, "bots" | "groups" | "pendingQueued">) {
  const visible = bots.filter((bot) => !bot.hidden);
  const agents = visible.map(({ id, name }) => ({ id, name }));
  const threads = crossBotAttentionThreads(bots, pendingQueued, undefined, groups).filter((row) => working(row.task));
  const seen = new Set(threads.map((row) => row.task.threadId));
  for (const bot of visible) {
    const more = [...runningRoutineRuns(bot), ...(bot.tasks ?? []).filter((task) => !isArchived(task) && handoffActive(task))];
    for (const task of more) {
      if (seen.has(task.threadId)) continue;
      seen.add(task.threadId);
      threads.push({ kind: "bot", botId: bot.id, botName: bot.name, task: { ...task, queued: false } });
    }
  }
  const rooms = new Map(groups.map((group) => [group.id, group]));
  return {
    agents,
    threads: threads.map((row) => ({
      row,
      botId: row.kind === "bot" ? row.botId : roomThreadSpeakerId(rooms.get(row.groupId)!, row.task.threadId),
    })),
  };
}

type Results =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; lines: TodayLine[] };

function ResultRow({ line, name, now, onOpen }: { line: TodayLine; name: string; now: number; onOpen?: () => void }) {
  const Status = line.ok ? Check : CircleAlert;
  const status = t(line.ok ? "missionControl.completed" : "chat.handoff.failed");
  const title = line.title || status;
  const body = (
    <>
      <Status size={16} aria-hidden="true" className={cn("mt-0.5 shrink-0", line.ok ? "text-ink-secondary" : "text-danger")} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] text-ink" title={title}>{title}</span>
        <span className="block truncate text-[12px] text-ink-secondary">{name} · {status} · {threadUpdatedLabel(line.at, now)}</span>
        {line.error && <span className="block break-words text-[12px] text-danger">{line.error}</span>}
      </span>
      {onOpen && <ArrowRight size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-secondary rtl:rotate-180" />}
    </>
  );
  const classes = "flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-start";
  return (
    <li data-mission-result={line.id}>
      {onOpen ? <button type="button" onClick={onOpen} className={cn(classes, "hover:bg-menu-hover focus-visible:outline-2 focus-visible:outline-focus")}>{body}</button>
        : <div className={classes}>{body}</div>}
    </li>
  );
}

export function MissionControl({ now, current, phone, onBack }: {
  now: number; current?: OpenThread; phone: boolean; onBack: () => void;
}) {
  const { agents, threads } = useStoreSelector(missionState, sameJson);
  const [picked, setPicked] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ connection: ReturnType<typeof relayLink>; value: Results } | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  const connection = relayLink();
  const store = useStoreRef();
  const showThreads = useShowThreads();
  useEffect(() => { back.current?.focus(); }, []);
  useEffect(() => {
    const request = new AbortController();
    setResult({ connection, value: { kind: "loading" } });
    void api<TodayReport>(`/api/today?since=${Date.now() - DAY_MS}`, { background: true, signal: request.signal, timeoutMs: 10_000 })
      .then((report) => {
        if (request.signal.aborted || connection !== relayLink()) return;
        if (!Array.isArray(report.lines)) throw new Error();
        setResult({ connection, value: { kind: "ready", lines: report.lines } });
      })
      .catch(() => {
        if (!request.signal.aborted && connection === relayLink()) setResult({ connection, value: { kind: "error" } });
      });
    return () => request.abort();
  }, [connection, attempt]);
  const summary = result?.connection === connection ? result.value : { kind: "loading" } as const;
  const names = new Map(agents.map(({ id, name }) => [id, name]));
  const filter = names.has(picked) ? picked : "";
  const active = threads.filter(({ botId }) => !filter || botId === filter).map(({ row }) => row);
  const completed = summary.kind === "ready" ? summary.lines
    .filter(({ botId }) => names.has(botId) && (!filter || filter === botId)).slice(0, RESULT_LIMIT) : [];
  const openActive = (row: AttentionThread) => {
    store.dispatch(attentionJumpAction(row));
    if (phone) closeInbox();
  };
  const openResult = (line: TodayLine, threadId: string) => {
    if (connection !== relayLink()) return;
    openThread(store.dispatch, { botId: line.botId, threadId }, store.state(), showThreads);
    if (phone) closeInbox();
  };

  return (
    <section aria-label={t("missionControl.title")} data-mission-control className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex flex-wrap items-center gap-1.5 px-2 pb-1.5">
        <button ref={back} type="button" aria-label={t("inbox.action.back")} title={t("inbox.action.back")} onClick={onBack}
          className={cn(smallButton, "touch:min-h-11 touch:min-w-11")}>
          <ArrowLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
        </button>
        <h2 className="min-w-0 flex-1 text-[14px] font-medium text-ink">{t("missionControl.title")}</h2>
      </div>
      {agents.length > 0 && <label className="flex items-center gap-2 px-[13px] pb-2 text-[13px] text-ink-secondary">
        <span>{t("missionControl.bot")}</span>
        <select value={filter} onChange={(event) => setPicked(event.target.value)}
          className="min-w-0 flex-1 rounded-md border border-hairline bg-panel px-2 py-1.5 text-ink focus-visible:outline-2 focus-visible:outline-focus">
          <option value="">{t("missionControl.allBots")}</option>
          {agents.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>}
      <section aria-label={t("missionControl.active")} className="border-t border-hairline/40 px-1.5 py-1.5">
        <h3 className="px-2 py-1 text-[12px] font-medium text-ink-secondary">{t("missionControl.active")}</h3>
        {active.length ? <AttentionThreadRows inset entries={active} current={current} onJump={openActive} />
          : <p className="px-2 py-2 text-[13px] text-ink-secondary">{t("missionControl.noActive")}</p>}
      </section>
      <section aria-label={t("missionControl.results")} className="border-t border-hairline/40 px-1.5 py-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1 ps-2">
          <h3 className="text-[12px] font-medium text-ink-secondary">{t("missionControl.results")}</h3>
          <button type="button" onClick={() => setAttempt((value) => value + 1)} disabled={summary.kind === "loading"} className={smallButton}>
            {t(summary.kind === "error" ? "common.tryAgain" : "missionControl.refresh")}
          </button>
        </div>
        {summary.kind === "loading" && <p role="status" className="px-2 py-2 text-[13px] text-ink-secondary">{t("missionControl.loading")}</p>}
        {summary.kind === "error" && <p role="alert" className="px-2 py-2 text-[13px] text-danger">{t("missionControl.error")}</p>}
        {summary.kind === "ready" && (completed.length
          ? <ul>{completed.map((line) => {
            const threadId = line.threadId;
            return <ResultRow key={line.id} line={line} name={names.get(line.botId)!} now={now} onOpen={threadId ? () => openResult(line, threadId) : undefined} />;
          })}</ul>
          : <p className="px-2 py-2 text-[13px] text-ink-secondary">{t("missionControl.noResults")}</p>)}
      </section>
    </section>
  );
}
