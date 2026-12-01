import { describe, expect, it } from "vitest";
import { comparisonReport, type ComparisonReportLane } from "./comparison-report";

const lanes: ComparisonReportLane[] = [
  { key: "one", label: "Connection A · Model A", selection: { instanceId: "a", model: "a1" }, threadId: "t1", status: "answered",
    replies: ["Separate answer"], elapsedMs: 240, usage: { input: 12, output: 16, costUsd: 0.002 } },
  { key: "two", label: "Connection B · Model B", selection: { instanceId: "b", model: "b2" }, threadId: "t2", status: "cancelled",
    replies: ["Partial text"] },
];

describe("comparison report", () => {
  it("keeps responses separate and labels estimated usage", () => {
    expect(comparisonReport("Original prompt", lanes, "one")).toEqual({
      version: 1,
      prompt: "Original prompt",
      preferredModel: lanes[0]!.selection,
      responses: [
        { label: lanes[0]!.label, selection: lanes[0]!.selection, threadId: "t1", status: "answered", replies: ["Separate answer"],
          elapsedMs: 240, usage: { inputTokens: 12, outputTokens: 16, estimatedCostUsd: 0.002 } },
        { label: lanes[1]!.label, selection: lanes[1]!.selection, threadId: "t2", status: "cancelled", replies: ["Partial text"] },
      ],
    });
  });

  it("only records a finished answer as preferred", () => {
    for (const preferred of [null, "two", "missing"]) {
      expect(comparisonReport("Original prompt", lanes, preferred).preferredModel).toBeNull();
    }
  });
});
