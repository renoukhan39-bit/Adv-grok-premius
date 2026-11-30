import { useEffect, useRef, useState } from "react";

import { compareAutomationRuns, runLine } from "@/lib/automations";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { RoutineRun } from "@/lib/routines";
import { api } from "@/state/store";
import type { RoutineRunHistoryPage } from "../../../shared/routine-history";

export function AutomationRunHistory({ automationId, recent, canLoad, onOpen }: {
  automationId: string;
  recent: RoutineRun[];
  canLoad: boolean;
  onOpen: (run: RoutineRun) => void;
}) {
  const [history, setHistory] = useState<RoutineRunHistoryPage | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "failed">("idle");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const load = async () => {
    if (request.current || history?.next === null) return;
    const controller = new AbortController();
    request.current = controller;
    setStatus("loading");
    const query = new URLSearchParams({ automation: automationId });
    if (history?.next) {
      query.set("before", String(history.next.at));
      query.set("beforeId", history.next.id);
    }
    try {
      const page = await api<RoutineRunHistoryPage>(`/api/routines?${query}`, { signal: controller.signal, timeoutMs: 15_000 });
      if (controller.signal.aborted) return;
      if (!Array.isArray(page.runs) || page.runs.some((run) => run.routineId !== automationId)
        || (page.next !== null && (!page.next || !Number.isSafeInteger(page.next.at) || typeof page.next.id !== "string"))) {
        throw new Error("Invalid automation history response");
      }
      setHistory((current) => ({ runs: [...(current?.runs ?? []), ...page.runs], next: page.next }));
      setStatus("idle");
    } catch {
      if (!controller.signal.aborted) setStatus("failed");
    } finally {
      request.current = null;
    }
  };

  const runs = history ? [...new Map([...history.runs, ...recent].map((run) => [run.id, run])).values()].sort(compareAutomationRuns) : recent;
  return (
    <section>
      <h3 className="mb-2 text-[13px] font-medium text-ink">{t(history ? "automations.panel.history" : "automations.panel.recent")}</h3>
      {runs.length === 0
        ? <p className="text-[13px] text-ink-secondary">{t("automations.panel.noRuns")}</p>
        : <ul className="space-y-1">{runs.map((run) => {
          const line = runLine(run);
          return (
            <li key={run.id} data-run-id={run.id}>
              <button type="button" disabled={!run.threadId} onClick={() => onOpen(run)} title={run.threadId ? t("automations.panel.open") : undefined}
                className="flex w-full items-baseline gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-raised disabled:hover:bg-transparent">
                <span className="shrink-0 text-ink-secondary">{line.when}</span>
                <span className={cn("shrink-0 font-semibold", line.mark === "✓" ? "text-success" : line.mark === "✗" ? "text-danger" : "text-warning")}>{line.mark}</span>
                <span className="min-w-0 truncate text-ink">{line.text}</span>
              </button>
            </li>
          );
        })}</ul>}
      {status === "failed" && <p role="alert" className="mt-2 text-[13px] text-danger">{t("automations.panel.historyFailed")}</p>}
      {(canLoad || history) && <button type="button" aria-disabled={status === "loading" || history?.next === null} onClick={() => void load()}
        className="ui-button mt-2 aria-disabled:pointer-events-none aria-disabled:opacity-60">
        {t(status === "loading" ? "automations.panel.loadingHistory" : history?.next === null ? "automations.panel.historyEnd"
          : history ? "automations.panel.olderRuns" : "automations.panel.showHistory")}
      </button>}
    </section>
  );
}
