import { describe, expect, it, vi } from "vitest";
import type { InstanceInfo } from "@/state/store";
import type { api } from "@/state/api";
import { comparisonModels, runComparison } from "./model-comparison";

const instance: InstanceInfo = {
  instanceId: "fixture",
  displayName: "Fixture",
  driverKind: "claudeAgent",
  snapshot: { state: "available", authenticated: true },
  models: { default: "quick", options: [{ id: "quick", label: "Quick" }, { id: "slow", label: "Slow" }] },
};

const models = comparisonModels([instance]);
const choices: Parameters<typeof runComparison>[2] = [
  { model: models[0]!, sendId: "quick-send", title: "Quick trial" },
  { model: models[1]!, sendId: "slow-send", title: "Slow trial" },
];

function server({ change = "", sendFailure = false, onCreate }: { change?: string; sendFailure?: boolean; onCreate?: () => void } = {}) {
  const request = vi.fn(async (path: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    if (path.endsWith("/tasks")) {
      expect(body).toMatchObject({ select: false, approvalMode: "ask" });
      const slow = body.comparisonModel.model === "slow";
      onCreate?.();
      return { task: {
        approvalMode: "ask",
        threadId: slow ? "slow-chat" : "quick-chat",
        modelSelection: slow && change === "model" ? { ...body.comparisonModel, model: "unexpected" } : body.comparisonModel,
        modelLocked: !(slow && change === "lock"),
        followsBotModel: false,
        ...(slow && change === "approval" ? { alwaysAllow: ["write"] } : {}),
      } };
    }
    if (sendFailure && body.threadId === "slow-chat") throw new Error("Spending limit reached");
    return { threadId: body.threadId, message: { id: body.sendId, sendId: body.sendId } };
  });
  return { request, api: request as typeof api };
}

describe("model comparison", () => {
  it("offers confirmed models from ready connections that support Ask", () => {
    const candidates = comparisonModels([
      { ...instance, models: { default: "", options: [...instance.models.options, { id: "blocked", label: "Blocked", orgBlocked: true }] } },
      { ...instance, instanceId: "offline", snapshot: { state: "unavailable" } },
      { ...instance, instanceId: "signed-out", snapshot: { state: "available", authenticated: false } },
      { ...instance, instanceId: "unconfirmed", modelsUnconfirmed: true },
    ]);
    expect(candidates.map((model) => model.selection)).toEqual([{ instanceId: "fixture", model: "quick" }, { instanceId: "fixture", model: "slow" }]);
  });

  it("sends the same prompt only after both confirmed selections in separate Ask chats", async () => {
    const f = server();
    const lanes = await runComparison(f.api, "atlas", choices, "Compare this text");
    expect(lanes.every((lane) => lane.receipt)).toBe(true);
    const calls = f.request.mock.calls;
    expect(calls.map(([path]) => path)).toEqual([
      "/api/bots/atlas/tasks", "/api/bots/atlas/tasks",
      "/api/bots/atlas/messages", "/api/bots/atlas/messages",
    ]);
    expect(calls.slice(-2).map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { threadId: "quick-chat", sendId: "quick-send", text: "Compare this text" },
      { threadId: "slow-chat", sendId: "slow-send", text: "Compare this text" },
    ]);
  });

  it.each(["model", "approval", "lock"])("sends zero prompts when the server does not confirm %s", async (change) => {
    const f = server({ change });
    const lanes = await runComparison(f.api, "atlas", choices, "Compare this text");
    expect(lanes.map((lane) => lane.threadId)).toEqual(["quick-chat", "slow-chat"]);
    expect(lanes[1].error).toContain(change === "approval" ? "couldn't create the requested Ask conversation" : "couldn't confirm");
    expect(f.request.mock.calls.every(([path]) => !path.endsWith("/messages"))).toBe(true);
  });

  it("retains the other response and reports a normal send refusal", async () => {
    const f = server({ sendFailure: true });
    const result = await runComparison(f.api, "atlas", choices, "Compare this text");
    expect(result[0].receipt?.message?.id).toBe("quick-send");
    expect(result[1].error).toBe("Spending limit reached");
    expect(f.request.mock.calls.filter(([path]) => path.endsWith("/messages"))).toHaveLength(2);
  });

  it("rejects duplicate choices without contacting the server", async () => {
    const f = server();
    await expect(runComparison(f.api, "atlas", [choices[0], choices[0]], "Compare this text")).rejects.toThrow("two different models");
    expect(f.request).not.toHaveBeenCalled();
  });

  it("sends zero prompts if the dialog closes during preparation", async () => {
    const controller = new AbortController();
    const f = server({ onCreate: () => controller.abort() });
    const result = await runComparison(f.api, "atlas", choices, "Compare this text", controller.signal);
    expect(result.every((lane) => !lane.receipt)).toBe(true);
    expect(f.request.mock.calls.every(([path]) => path.endsWith("/tasks"))).toBe(true);
  });
});
