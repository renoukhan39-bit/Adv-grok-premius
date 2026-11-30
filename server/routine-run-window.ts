import { isRoutineProblemRun } from "../shared/routines.ts";
import { compareRoutineHistory, routineRunCursor, type RoutineRunHistoryCursor, type RoutineRunHistoryPage } from "../shared/routine-history.ts";
import { routineForViewer, routineRunVisible, routineVisible, type VisibleSet } from "./bot-visibility.ts";
import type { Occurrence } from "./routine-ledger.ts";
import type { Routine, RoutineManager, RoutineRun } from "./routines.ts";

/** However old they are, each automation keeps at least this many of its newest runs in the app's window. */
export const NEWEST_RUNS_PER_AUTOMATION = 5;
const HISTORY_PAGE_SIZE = 20;

const ACTIVE = new Set<RoutineRun["status"]>(["queued", "running", "waiting"]);

/** The runs the app loads at start (`GET /api/routines?since=`): those scheduled since `since`, and, whatever their age,
 * every unfinished run, every failed or missed run not yet seen, and each automation's newest runs back to its newest
 * settled run that was no problem, so its status, its run of failures and its latest runs read as with every run loaded.
 * `newestFirst` is ordered by scheduledFor, newest first. */
export function appRunWindow(newestFirst: readonly RoutineRun[], since: number): RoutineRun[] {
  const reach = new Map<string, { count: number; settled: boolean }>();
  return newestFirst.filter((run) => {
    const own = reach.get(run.routineId) ?? { count: 0, settled: false };
    reach.set(run.routineId, own);
    const reached = own.count < NEWEST_RUNS_PER_AUTOMATION || !own.settled;
    own.count += 1;
    if (run.status !== "cancelled" && !ACTIVE.has(run.status) && !isRoutineProblemRun(run)) own.settled = true;
    return reached || run.scheduledFor >= since || ACTIVE.has(run.status) || (isRoutineProblemRun(run) && !run.seenAt);
  });
}

/** `since` asks for the app's window; `from` and `to` for exactly the runs scheduled in that range; `thread` for the
 * runs that worked in one conversation; nothing, for every run. */
export function routineRunsFor(listRuns: (from?: number, to?: number) => RoutineRun[], query: URLSearchParams): RoutineRun[] {
  const time = (name: string) => {
    const raw = query.get(name);
    const value = raw === null ? Number.NaN : Number(raw);
    return Number.isFinite(value) ? value : undefined;
  };
  const since = time("since"), thread = query.get("thread");
  if (thread) return listRuns().filter((run) => run.threadId === thread);
  return since === undefined ? listRuns(time("from"), time("to")) : appRunWindow(listRuns(), since);
}

/** A scheduled occurrence as the app reads it: when it was due, how it ended and why, how often it started, and its run rows. */
export type RoutineOccurrence = Omit<Occurrence, "routineId" | "lastStartAt" | "lease">;

/** `history` names one routine: its scheduled occurrences from the ledger, newest first, beside the runs. Nothing for a
 * routine the asker may not see, or when no routine is named. */
export function routineHistoryFor(manager: { listRoutines(): Routine[]; occurrences(routineId: string): Occurrence[] }, query: URLSearchParams,
  visible: (routine: Routine) => boolean): { occurrences?: RoutineOccurrence[] } {
  const routine = manager.listRoutines().find((candidate) => candidate.id === query.get("history"));
  if (!routine || !visible(routine)) return {};
  return { occurrences: manager.occurrences(routine.id).map(({ routineId: _routineId, lastStartAt: _lastStartAt, lease: _lease, ...occurrence }) => occurrence) };
}

export function routineRunHistoryPage(runs: readonly RoutineRun[], automationId: string, cursor: RoutineRunHistoryCursor | null,
  canRead: (run: RoutineRun) => boolean): RoutineRunHistoryPage {
  const rows = runs.filter((run) => run.routineId === automationId && canRead(run))
    .map((run) => ({ run, cursor: routineRunCursor(run) }))
    .filter((row) => !cursor || compareRoutineHistory(row.cursor, cursor) > 0)
    .sort((left, right) => compareRoutineHistory(left.cursor, right.cursor));
  return {
    runs: rows.slice(0, HISTORY_PAGE_SIZE).map((row) => row.run),
    next: rows.length > HISTORY_PAGE_SIZE ? rows[HISTORY_PAGE_SIZE - 1]!.cursor : null,
  };
}

export function routineRunResponse(manager: Pick<RoutineManager, "listRuns" | "listRoutines" | "occurrences">, query: URLSearchParams, visible: VisibleSet) {
  const automationId = query.get("automation");
  const canRead = (run: RoutineRun) => routineRunVisible(run, visible);
  if (automationId !== null) {
    const before = query.get("before"), beforeId = query.get("beforeId");
    const at = Number(before);
    const cursor = before && /^\d{1,16}$/.test(before) && Number.isSafeInteger(at) && beforeId && beforeId.length <= 128 ? { at, id: beforeId } : null;
    if (!automationId.length || automationId.length > 128 || (!cursor && (before !== null || beforeId !== null))) {
      return { status: 400, body: { error: "Invalid automation history query." } };
    }
    return { status: 200, body: routineRunHistoryPage(manager.listRuns(undefined, undefined, automationId), automationId, cursor, canRead) };
  }
  return { status: 200, body: {
    routines: manager.listRoutines().filter((routine) => routineVisible(routine, visible)).map((routine) => routineForViewer(routine, visible)),
    runs: routineRunsFor((from, to) => manager.listRuns(from, to), query).filter(canRead),
    ...routineHistoryFor(manager, query, (routine) => routineVisible(routine, visible)),
  } };
}
