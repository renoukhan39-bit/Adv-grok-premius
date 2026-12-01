// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ComparisonModel } from "@/lib/model-comparison";
import type { Bot } from "@/state/store";

const mocks = vi.hoisted(() => ({ api: vi.fn(), download: vi.fn(), dispatch: vi.fn() }));
vi.mock("@/state/store", () => ({ api: mocks.api, openBotThread: vi.fn() }));
vi.mock("@/state/store-select", () => ({
  useStoreDispatch: () => mocks.dispatch,
  useStoreSelector: (read: (state: { bots: [] }) => unknown) => read({ bots: [] }),
}));
vi.mock("@/lib/stop-turn", () => ({ useLiveTurn: () => undefined, sendStop: vi.fn() }));
vi.mock("@/lib/download-file", () => ({ downloadFile: mocks.download }));
vi.mock("@/components/EngineLibrary", () => ({ engineReady: () => true }));
vi.mock("@/state/live-reply", () => ({
  useLiveTranscriptLayout: (_thread: string, rows: unknown[]) => rows,
  useLiveRow: (_thread: string, row: { text?: string }) => row,
}));

const { ModelComparison } = await import("./ModelComparison");
const models: ComparisonModel[] = [
  { key: "alpha", label: "Alpha", selection: { instanceId: "a", model: "m1" } },
  { key: "beta", label: "Beta", selection: { instanceId: "b", model: "m2" } },
];

let root: Root;
let host: HTMLDivElement;
const dialog = () => document.querySelector<HTMLElement>("[role=dialog]")!;
const button = (label: string) => [...dialog().querySelectorAll("button")].find((item) => item.textContent === label)!;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  mocks.api.mockReset();
  mocks.download.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it("waits for each lane, then downloads separate replies with the selected preference", async () => {
  const sent = new Map<string, Record<string, unknown>>();
  let finishBeta!: () => void;
  const betaDone = new Promise<void>((resolve) => { finishBeta = resolve; });
  mocks.api.mockImplementation(async (path: string, init?: { body?: string }) => {
    if (path.endsWith("/tasks")) {
      const { comparisonModel } = JSON.parse(init?.body ?? "{}");
      return { task: { threadId: comparisonModel.instanceId, approvalMode: "ask", modelLocked: true, followsBotModel: false, modelSelection: comparisonModel } };
    }
    if (path === "/api/bots/bot/messages") {
      const { threadId, sendId, text } = JSON.parse(init?.body ?? "{}");
      const message = { id: threadId + "-prompt", sendId, text, role: "user", kind: "text", at: 100 };
      sent.set(threadId, message);
      return { threadId, message };
    }
    const thread = path.split("/")[3]!;
    if (thread === "b") await betaDone;
    return { messages: [
      sent.get(thread),
      { id: thread + "-tool", role: "bot", kind: "activity", text: "Tool log", at: 200 },
      { id: thread + "-reply", role: "bot", kind: "text", text: "Reply " + thread, turnTerminal: true, turnCompletedAt: 350, at: 300 },
    ] };
  });
  await act(async () => root.render(createElement(ModelComparison, { models, bot: { id: "bot", name: "A bot" } as Bot, onClose: vi.fn() })));
  for (const [index, select] of [...dialog().querySelectorAll("select")].entries()) {
    await act(async () => { select.value = models[index]!.key; select.dispatchEvent(new Event("change", { bubbles: true })); });
  }
  const field = dialog().querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, "Compare these options.");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("Send to both models").click());
  expect(button("Download comparison (JSON)").disabled).toBe(true);
  await act(async () => finishBeta());
  const beta = dialog().querySelectorAll("section")[1]!;
  const preference = [...beta.querySelectorAll("button")].find((item) => item.textContent === "Mark as preferred")!;
  await act(async () => preference.click());
  expect(preference.getAttribute("aria-pressed")).toBe("true");
  await act(async () => button("Download comparison (JSON)").click());
  const [filename, file] = mocks.download.mock.calls[0]!;
  expect(filename).toBe("model-comparison.json");
  expect(JSON.parse(await (file as Blob).text())).toEqual({
    version: 1,
    prompt: "Compare these options.",
    preferredModel: models[1]!.selection,
    responses: models.map((model, index) => ({
      label: model.label, selection: model.selection, threadId: model.selection.instanceId,
      status: "answered", replies: [index === 0 ? "Reply a" : "Reply b"], elapsedMs: 250,
    })),
  });
});
