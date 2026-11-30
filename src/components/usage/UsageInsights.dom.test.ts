// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { InsightBucket, InsightEntry, InsightTotals, UsageInsights } from "../../../shared/usage-insights";
import { setRelayLink } from "@/lib/relay-server";

const fixture = vi.hoisted(() => ({ api: vi.fn(), state: { bots: [], instances: [] } }));
vi.mock("@/state/store", async (original) => ({
  ...await original<typeof import("@/state/store")>(),
  api: fixture.api,
  useStore: () => ({ state: fixture.state }),
}));
const { UsageInsightsPanel } = await import("./UsageInsights");

const week = { from: "2026-11-24", to: "2026-11-30" };
const today = { from: "2026-11-30", to: "2026-11-30" };
const counts = { input: 120, cachedInput: 30, output: 24, reasoning: 10, turns: 2, costUsd: 0.01, errors: 0, durationMs: 14000, timedTurns: 2 };
const totals: InsightTotals = { ...counts, unpriced: 1, tools: 2, days: 7, activeDays: 1 };
const model: InsightEntry = { ...counts, key: "model:alpha", label: "Alpha" };
const bucket: InsightBucket = { ...counts, start: week.to, unpriced: 1, models: { "model:alpha": 144 }, modelCosts: { "model:alpha": 0.01 } };
const data: UsageInsights = {
  ...week, timeZone: "Asia/Kolkata", unit: "day", totals, previous: { ...totals, costUsd: null },
  buckets: [bucket], hours: Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0)),
  models: [model], bots: [], engines: [], people: [{ ...model, key: "private-user-id", label: "A teammate" }], routines: [], departments: [],
};

let host: HTMLDivElement;
let root: Root;
let download: { name: string; url: string } | undefined;
const button = () => [...host.querySelectorAll("button")].find((candidate) => candidate.textContent === "Download report (JSON)");
const render = (range = week) => act(async () => root.render(createElement(UsageInsightsPanel, {
  range, version: 0, metric: "tokens", groupLabel: (_group, entry) => entry.label, card: "",
})));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.api.mockReset().mockResolvedValue(data);
  download = undefined;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  setRelayLink(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("downloads displayed aggregates and estimate metadata without another request or private identifiers", async () => {
  const url = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:usage-report");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    download = { name: this.download, url: this.getAttribute("href")! };
  });
  await render();
  await act(async () => button()?.click());
  expect(download).toEqual({ name: "usage-insights-2026-11-24-2026-11-30.json", url: "blob:usage-report" });
  const blob = url.mock.calls[0]![0] as Blob;
  expect(blob.type).toBe("application/json");
  const payload = await blob.text();
  expect(JSON.parse(payload)).toMatchObject({
    version: 1, ...week, timeZone: "Asia/Kolkata",
    cost: { currency: "USD", mayIncludeEstimates: true, mayIncludeSubscriptionEquivalents: true, excludesUnpricedTurns: true },
    totals, previous: { costUsd: null }, buckets: [{ start: week.to, input: 120, unpriced: 1 }],
    models: [{ label: "Alpha", costUsd: 0.01 }],
  });
  expect(payload).not.toContain("private-user-id");
  expect(payload).not.toContain("A teammate");
  expect(payload).not.toContain("model:alpha");
  expect(fixture.api).toHaveBeenCalledTimes(1);
});

it("blocks export of yesterday's snapshot while loading or after the new period fails", async () => {
  await render();
  expect(button()?.disabled).toBe(false);
  let rejectRequest!: (error: Error) => void;
  fixture.api.mockReturnValueOnce(new Promise((_, reject) => { rejectRequest = reject; }));
  await render(today);
  expect(button()?.disabled).toBe(true);
  await act(async () => rejectRequest(new Error("Usage unavailable")));
  expect(button()).toBeUndefined();
  expect(host.querySelector('[role="alert"]')?.textContent).toBe("Usage unavailable");
});

it("refuses a pre-existing report if the relay changes before the next render", async () => {
  const url = vi.spyOn(URL, "createObjectURL");
  await render();
  setRelayLink({ fetch: vi.fn(), close: vi.fn() });
  await act(async () => button()?.click());
  expect(url).not.toHaveBeenCalled();
  expect(host.querySelector('[role="alert"]')?.textContent).toBe("Couldn’t download the usage report.");
});
