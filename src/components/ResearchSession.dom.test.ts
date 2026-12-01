// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/state/api";
import { ResearchSession } from "./ResearchSession";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const f = vi.hoisted(() => ({
  api: vi.fn(),
  append: vi.fn(),
  download: vi.fn(),
  state: { activeView: "chat", selectedId: "bot", bots: [{ id: "bot", threadId: "one" }] },
}));
vi.mock("@/state/store", async () => ({ api: f.api, ApiError: (await import("@/state/api")).ApiError }));
vi.mock("@/state/store-ref", () => ({ useStoreRef: () => ({ state: () => f.state }) }));
vi.mock("@/state/store-select", () => ({ useStoreSelector: (select: (state: typeof f.state) => unknown) => select(f.state) }));
vi.mock("@/lib/drafts", () => ({ appendComposerDraft: f.append }));
vi.mock("@/lib/download-file", () => ({ downloadFile: f.download }));

const plan = {
  objective: "Compare the water reports",
  questions: ["Which methods changed?"],
  sources: [{ id: "d0266d83-e1b8-42cd-8bc6-f5397696c034", title: "Report", url: "https://example.test/report", notes: "A private evidence note", reviewed: false }],
};
const stored = { revision: 2, updatedAt: 101, plan };
let root: Root;
const onClose = vi.fn<() => void>();
beforeEach(() => {
  f.api.mockReset().mockResolvedValue({ session: stored });
  f.append.mockReset();
  f.download.mockReset();
  f.state.bots[0]!.threadId = "one";
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  onClose.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
});
const open = () => act(async () => root.render(createElement(ResearchSession, { botId: "bot", threadId: "one", onClose })));
const button = (label: string) => [...document.querySelectorAll("button")].find((item) => item.textContent === label)!;
function change(field: HTMLTextAreaElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

it("loads the saved plan, saves edited questions with a revision, and downloads the saved report", async () => {
  await open();
  expect(f.api).toHaveBeenCalledWith("/api/bots/bot/tasks/one/research-session", expect.objectContaining({ signal: expect.any(AbortSignal) }));
  expect(document.querySelector("a")?.rel).toBe("noreferrer noopener");
  const question = [...document.querySelectorAll("textarea")][1]!;
  await act(async () => change(question, "First question\nSecond question"));
  expect(button("Download report").disabled).toBe(true);
  const updated = { ...stored, revision: 3, plan: { ...plan, questions: ["First question", "Second question"] } };
  f.api.mockResolvedValueOnce({ session: updated });
  await act(async () => button("Save").click());
  const save = f.api.mock.calls.at(-1)?.[1];
  expect(save.method).toBe("PUT");
  expect(JSON.parse(save.body)).toEqual({ revision: 2, plan: updated.plan });
  await act(async () => button("Download report").click());
  const [filename, report] = f.download.mock.calls[0]!;
  expect(filename).toBe("research-one.json");
  expect(JSON.parse(await (report as Blob).text())).toEqual({ version: 1, ...updated });
  expect(f.api).toHaveBeenCalledTimes(2);
});

it("requires the matching active thread and stages only the objective and questions without sending", async () => {
  await open();
  f.state.bots[0]!.threadId = "two";
  await act(async () => button("Add plan to draft").click());
  expect(f.append).not.toHaveBeenCalled();
  f.state.bots[0]!.threadId = "one";
  await open();
  await act(async () => button("Add plan to draft").click());
  expect(f.append.mock.calls).toEqual([["bot:bot:one", "Research plan\nCompare the water reports\n- Which methods changed?"]]);
  expect(f.api).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledOnce();
});

it("blocks stale saves and preserves edits until the user reloads the saved plan", async () => {
  await open();
  const objective = document.querySelector("textarea")!;
  await act(async () => change(objective, "My unsaved revision"));
  f.api.mockRejectedValueOnce(new ApiError("Conflict", 409));
  await act(async () => button("Save").click());
  expect(document.querySelector("[role='alert']")?.textContent).toContain("Reload");
  expect(objective.value).toBe("My unsaved revision");
  expect(button("Save").disabled).toBe(true);
  const latest = { ...stored, revision: 3, plan: { ...plan, objective: "Saved in another window" } };
  f.api.mockResolvedValueOnce({ session: latest });
  await act(async () => button("Reload saved plan").click());
  expect(objective.value).toBe(latest.plan.objective);
  expect(document.querySelector("[role='alert']")).toBeNull();
});
