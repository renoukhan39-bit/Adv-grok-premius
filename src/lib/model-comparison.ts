import { supportsApprovalMode } from "../../shared/approval-mode";
import { sameModelSelection } from "../../shared/thread-model";
import type { InstanceInfo, Message, ModelSelection, Task } from "@/state/store";
import type { api } from "@/state/api";
import { engineReady } from "@/components/EngineLibrary";
import { t } from "@/lib/i18n";

export const MAX_COMPARISON_PROMPT = 16_000;

export interface ComparisonModel {
  key: string;
  label: string;
  selection: ModelSelection;
}

type Pair<T> = [T, T];

export function comparisonModels(instances: readonly InstanceInfo[]): ComparisonModel[] {
  return instances.flatMap((instance) => {
    if (!engineReady(instance) || instance.policy || instance.modelsUnconfirmed || !supportsApprovalMode(instance.driverKind, "ask")) return [];
    return instance.models.options.flatMap((model) => model.id.trim() && !model.orgBlocked && !model.needsCliUpdate
      ? [{
          key: JSON.stringify([instance.instanceId, model.id]),
          label: `${instance.displayName} · ${model.label}`,
          selection: { instanceId: instance.instanceId, model: model.id },
        }]
      : []);
  });
}

interface ComparisonRequest {
  model: ComparisonModel;
  sendId: string;
  title: string;
}

type Lane = ComparisonRequest & {
  threadId?: string;
  receipt?: { message?: Message; queueId?: string };
  error?: string;
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function runComparison(
  request: typeof api,
  botId: string,
  choices: Pair<ComparisonRequest>,
  text: string,
  signal?: AbortSignal,
): Promise<Pair<Lane>> {
  if (sameModelSelection(choices[0].model.selection, choices[1].model.selection) || !text.trim() || text.length > MAX_COMPARISON_PROMPT) {
    throw new Error(t("compare.invalid"));
  }
  signal?.throwIfAborted();
  const url = `/api/bots/${encodeURIComponent(botId)}`;
  const prepare = async (lane: ComparisonRequest): Promise<Lane> => {
    let threadId: string | undefined;
    try {
      const created = await request<{ task?: Task }>(`${url}/tasks`, {
        method: "POST", body: JSON.stringify({ title: lane.title, approvalMode: "ask", select: false, comparisonModel: lane.model.selection }), timeoutMs: 15_000, signal,
      });
      threadId = created.task?.threadId;
      if (!threadId || created.task?.approvalMode !== "ask" || created.task.autoApprove || created.task.alwaysAllow?.length) {
        throw new Error(t("compare.prepareRefusal"));
      }
      const task = created.task;
      if (task.modelLocked !== true || task.followsBotModel !== false || !task.modelSelection || !sameModelSelection(task.modelSelection, lane.model.selection)) {
        throw new Error(t("compare.selectionRefusal"));
      }
      return { ...lane, threadId };
    } catch (error) {
      return { ...lane, threadId, error: errorText(error) };
    }
  };

  const prepared = await Promise.all([prepare(choices[0]), prepare(choices[1])]);
  if (signal?.aborted || prepared.some((lane) => lane.error)) return prepared;

  const send = async (lane: Lane): Promise<Lane> => {
    try {
      signal?.throwIfAborted();
      const receipt = await request<{ threadId: string; message?: Message; queueId?: string }>(`${url}/messages`, {
        method: "POST", body: JSON.stringify({ threadId: lane.threadId, text, sendId: lane.sendId }), timeoutMs: 30_000, signal,
      });
      if (receipt.threadId !== lane.threadId || !(receipt.message || receipt.queueId)) {
        throw new Error(t("compare.sendUnconfirmed"));
      }
      return { ...lane, receipt };
    } catch (error) {
      return { ...lane, error: errorText(error) };
    }
  };
  return Promise.all([send(prepared[0]), send(prepared[1])]);
}

export type ComparisonResult = Awaited<ReturnType<typeof runComparison>>[number];
