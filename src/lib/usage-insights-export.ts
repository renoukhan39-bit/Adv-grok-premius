import type { UsageInsights } from "../../shared/usage-insights";
import { downloadFile } from "./download-file";

export function downloadUsageInsights(data: UsageInsights): void {
  const { from, to, timeZone, unit, totals, previous, buckets, hours, models } = data;
  const report = {
    version: 1,
    from,
    to,
    timeZone,
    unit,
    cost: { currency: "USD", mayIncludeEstimates: true, mayIncludeSubscriptionEquivalents: true, excludesUnpricedTurns: true },
    totals,
    previous,
    buckets: buckets.map(({ start, input, cachedInput, output, reasoning, turns, costUsd, unpriced, errors, durationMs, timedTurns }) => ({
      start, input, cachedInput, output, reasoning, turns, costUsd, unpriced, errors, durationMs, timedTurns,
    })),
    hours,
    models: models.map(({ label, input, cachedInput, output, reasoning, turns, costUsd, errors, durationMs, timedTurns }) => ({
      label, input, cachedInput, output, reasoning, turns, costUsd, errors, durationMs, timedTurns,
    })),
  };
  downloadFile(`usage-insights-${from}-${to}.json`, new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
}
