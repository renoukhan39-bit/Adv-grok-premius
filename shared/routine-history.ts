import type { RoutineRun } from "./routines.ts";

export interface RoutineRunHistoryCursor {
  at: number;
  id: string;
}

export interface RoutineRunHistoryPage {
  runs: RoutineRun[];
  next: RoutineRunHistoryCursor | null;
}

export function routineRunTime(run: RoutineRun): number {
  return run.startedAt ?? run.scheduledFor ?? run.createdAt;
}

export function compareRoutineHistory(left: RoutineRunHistoryCursor, right: RoutineRunHistoryCursor): number {
  return right.at - left.at || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
}

export function routineRunCursor(run: RoutineRun): RoutineRunHistoryCursor {
  return { at: routineRunTime(run), id: run.id };
}
