import { describe, expect, it } from "vitest";
import type { InstanceInfo, ModelSelection } from "@/state/store";
import { recommendModel } from "./model-recommendation";

type Model = InstanceInfo["models"]["options"][number];
const model = (id: string, facts: Partial<Model> = {}): Model => ({ id, label: id, ...facts });
const connection = (id: string, options: Model[], facts: Partial<InstanceInfo> = {}): InstanceInfo => ({
  instanceId: id, driverKind: "fixture", displayName: id, snapshot: { state: "available", authenticated: true },
  models: { default: options[0]?.id ?? "", options },
  ...facts,
});
const selection: ModelSelection = { instanceId: "a", model: "current" };

describe("model recommendations", () => {
  it("keeps a ready selection and prefers the same connection if that model is no longer available", () => {
    const a = connection("a", [model("default"), model("current")]);
    const b = connection("b", [model("other")]);
    expect(recommendModel([b, a], selection, "ready", [])?.model.id).toBe("current");
    expect(recommendModel([b, a], { ...selection, model: "gone" }, "ready", [])?.model.id).toBe("default");
  });

  it("excludes blocked, unhealthy and unconfirmed connections and models", () => {
    const reportedLarge = [model("large", { contextWindow: 1_000_000 })];
    const good = connection("ok", [
      model("blocked", { contextWindow: 1_000_000, orgBlocked: true }),
      model("old", { contextWindow: 1_000_000, needsCliUpdate: "3.0.0" }),
      model("supported", { contextWindow: 32_000 }),
    ]);
    const instances = [
      connection("policy", reportedLarge, { policy: { organizationName: "Acme", reason: "disabled" } }),
      connection("down", reportedLarge, { snapshot: { state: "unavailable" } }),
      connection("signed-out", reportedLarge, { snapshot: { state: "available", authenticated: false } }),
      connection("unconfirmed", reportedLarge, { modelsUnconfirmed: true }),
      connection("unreadable", reportedLarge, { modelsUnreadable: "timedOut" }),
      connection("free-fallback", reportedLarge, { snapshot: { state: "available", freeFallback: true } }),
      connection("test-failed", reportedLarge, { aiTest: "failed" }),
      connection("expired", reportedLarge, { trialCredit: "used_up" }),
      connection("held", reportedLarge),
      good,
    ];
    expect(recommendModel(instances, selection, "context", [{ engine: "held", blocked: true }])).toEqual({
      instance: good, model: good.models.options[2],
    });
  });

  it("chooses the largest valid reported context and ignores missing or malformed facts", () => {
    const a = connection("a", [model("current", { contextWindow: 20_000 }), model("malformed", { contextWindow: Infinity })]);
    const b = connection("b", [model("unknown"), model("large", { contextWindow: 131_072 })]);
    expect(recommendModel([a, b], selection, "context", [])?.model.id).toBe("large");
    expect(recommendModel([connection("b", [model("unknown")])], selection, "context", [])).toBeNull();
  });

  it("requires model-level evidence for loading, images and reasoning", () => {
    const a = connection("a", [
      model("current", { local: { vision: false } }),
      model("loaded", { loaded: true }),
      model("vision", { local: { vision: true } }),
      model("reasoning", { variants: [{ id: "high", label: "High" }] }),
    ], { capabilities: { images: true, modelVariants: true } });
    const b = connection("b", [model("unknown")], { capabilities: { images: true, effortLevels: ["high"] } });
    expect(recommendModel([a, b], selection, "loaded", [])?.model.id).toBe("loaded");
    expect(recommendModel([a, b], selection, "vision", [])?.model.id).toBe("vision");
    expect(recommendModel([a, b], selection, "reasoning", [])?.model.id).toBe("reasoning");
    expect(recommendModel([b], selection, "vision", [])).toBeNull();
    expect(recommendModel([b], selection, "reasoning", [])).toBeNull();
  });
});
