import type { InstanceInfo, ModelSelection } from "@/state/store";
import type { EngineLimit } from "./limit-resets";

export const RECOMMENDATION_GOALS = ["ready", "loaded", "context", "vision", "reasoning"] as const;
export type RecommendationGoal = typeof RECOMMENDATION_GOALS[number];

type Model = InstanceInfo["models"]["options"][number];
type Recommendation = { instance: InstanceInfo; model: Model };

export function recommendModel(
  instances: readonly InstanceInfo[],
  selection: ModelSelection,
  goal: RecommendationGoal,
  limits: readonly Pick<EngineLimit, "engine" | "blocked" | "meter">[],
): Recommendation | null {
  const blocked = new Set(limits.filter((limit) => limit.blocked && !limit.meter).map((limit) => limit.engine));
  const match = (instance: InstanceInfo, model: Model): number => {
    switch (goal) {
      case "ready": return 1;
      case "loaded": return model.loaded === true ? 1 : 0;
      case "context": return typeof model.contextWindow === "number" && Number.isSafeInteger(model.contextWindow) ? model.contextWindow : 0;
      case "vision": return model.local?.vision === true && instance.capabilities?.images === true ? 1 : 0;
      case "reasoning": return instance.capabilities?.modelVariants && model.variants?.length ? 1 : 0;
    }
  };
  let best: Recommendation | null = null;
  let bestMatch = 0;
  let bestPreference = -1;
  for (const instance of instances) {
    if (instance.policy || blocked.has(instance.instanceId) || instance.snapshot.state !== "available"
      || instance.snapshot.authenticated === false || instance.snapshot.freeFallback || instance.aiTest === "failed"
      || instance.modelsUnconfirmed || instance.modelsUnreadable || (instance.trialCredit && instance.trialCredit !== "active")) continue;
    const sameConnection = instance.instanceId === selection.instanceId;
    for (const model of instance.models.options) {
      if (!model.id.trim() || model.orgBlocked || model.needsCliUpdate !== undefined) continue;
      const fit = match(instance, model);
      const preference = (sameConnection ? 2 : 0)
        + (sameConnection && model.id === selection.model ? 2 : 0)
        + (model.id === instance.models.default ? 1 : 0);
      if (fit <= 0 || fit < bestMatch || (fit === bestMatch && preference <= bestPreference)) continue;
      best = { instance, model };
      bestMatch = fit;
      bestPreference = preference;
    }
  }
  return best;
}
