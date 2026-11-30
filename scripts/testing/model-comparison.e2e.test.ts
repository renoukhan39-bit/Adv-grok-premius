import { expect, it } from "vitest";
import { launchVerificationServer } from "../control-omb.ts";
import { hostTimeout } from "../../server/testing/host-timeout.ts";
import type { api } from "../../src/state/api";
import type { Bot, InstanceInfo, Message } from "../../src/state/store";
import { comparisonModels, runComparison } from "../../src/lib/model-comparison";

it("runs the same prompt in two independently selected Ask conversations through the normal server", async () => {
  const fixture = await launchVerificationServer();
  const { url } = fixture.info;
  const request: typeof api = async (path, init) => {
    const response = await fetch(url + path, { ...init, headers: { "content-type": "application/json", origin: url } });
    const body = await response.json();
    if (!response.ok) throw new Error(`${response.status}: ${JSON.stringify(body)}`);
    return body;
  };
  try {
    await expect.poll(async () => {
      const { instances } = await request<{ instances: InstanceInfo[] }>("/api/instances");
      return comparisonModels(instances).filter((choice) => choice.selection.instanceId === "claude").length;
    }, { timeout: hostTimeout(12_000) }).toBeGreaterThanOrEqual(2);
    const { instances } = await request<{ instances: InstanceInfo[] }>("/api/instances");
    const [first, second] = comparisonModels(instances).filter((choice) => choice.selection.instanceId === "claude");
    const [bot] = (await request<{ bots: Bot[] }>("/api/bots?messages=0")).bots;
    const text = "Compare approaches to this verification task";
    const results = await runComparison(request, bot.id, [
      { model: first, sendId: "comparison-dry-run-1", title: "First fixture comparison" },
      { model: second, sendId: "comparison-dry-run-2", title: "Second fixture comparison" },
    ], text);
    expect(results.map((result) => result.error)).toEqual([undefined, undefined]);
    expect(results[0].threadId).not.toBe(results[1].threadId);
    for (const result of results) {
      await expect.poll(async () => {
        const { messages } = await request<{ messages: Message[] }>(`/api/threads/${result.threadId}/messages`);
        return messages.some((message) => message.role === "bot" && message.kind === "text" && message.turnTerminal);
      }, { timeout: hostTimeout(20_000) }).toBe(true);
      const { messages } = await request<{ messages: Message[] }>(`/api/threads/${result.threadId}/messages`);
      const prompts = messages.filter((message) => message.role === "user");
      expect(prompts).toHaveLength(1);
      expect(prompts[0]).toMatchObject({ text, sendId: result.sendId });
    }
    const [saved] = (await request<{ bots: Bot[] }>("/api/bots?messages=0")).bots;
    expect(saved.threadId).toBe(bot.threadId);
    expect(saved.modelSelection).toEqual(bot.modelSelection);
    for (const result of results) {
      expect(saved.tasks?.find((task) => task.threadId === result.threadId)).toMatchObject({
        modelSelection: result.model.selection, approvalMode: "ask", modelLocked: true, followsBotModel: false,
      });
      await expect(request(`/api/bots/${bot.id}/tasks/${result.threadId}`, {
        method: "PATCH", body: JSON.stringify({ modelSelection: (result === results[0] ? second : first).selection }),
      })).rejects.toThrow("comparison conversation keeps its selected model");
    }
  } finally {
    await fixture.close();
  }
}, hostTimeout(80_000));
