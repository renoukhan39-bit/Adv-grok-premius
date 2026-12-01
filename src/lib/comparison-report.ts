import type { ModelSelection } from "@/state/store";

export interface ComparisonAnswer {
  status: "answered" | "no-answer" | "cancelled" | "unconfirmed" | "unsent";
  replies: string[];
  elapsedMs?: number;
  usage?: { input: number; output: number; costUsd?: number };
}

export interface ComparisonReportLane extends ComparisonAnswer {
  key: string;
  label: string;
  selection: ModelSelection;
  threadId?: string;
}

export function comparisonReport(prompt: string, lanes: readonly ComparisonReportLane[], preferred: string | null) {
  const preferredLane = lanes.find((lane) => lane.key === preferred && lane.status === "answered");
  return {
    version: 1,
    prompt,
    preferredModel: preferredLane?.selection ?? null,
    responses: lanes.map(({ key: _key, usage, ...lane }) => ({
      ...lane,
      ...(usage && {
        usage: {
          inputTokens: usage.input,
          outputTokens: usage.output,
          ...(typeof usage.costUsd === "number" && { estimatedCostUsd: usage.costUsd }),
        },
      }),
    })),
  };
}
