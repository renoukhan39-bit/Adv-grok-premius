// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { loadWorkflows, newWorkflow, WORKFLOW_STORAGE_KEY } from "@/lib/local-workflow";
import WorkflowBuilder from "./WorkflowBuilder";

let root: Root;
let host: HTMLDivElement;
let onClose: () => void;
const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]')!;
const button = (label: string) => [...dialog().querySelectorAll("button")].find((element) => element.textContent?.trim() === label)!;
const click = (label: string) => act(async () => button(label).click());
const render = () => act(async () => root.render(createElement(WorkflowBuilder, { onClose })));
const field = (element: HTMLInputElement | HTMLTextAreaElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
});

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  onClose = vi.fn();
  localStorage.removeItem(WORKFLOW_STORAGE_KEY);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  localStorage.removeItem(WORKFLOW_STORAGE_KEY);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("edits, runs, and reopens a saved definition without saving the sample or treating it as markup", async () => {
  const fetcher = vi.spyOn(globalThis, "fetch");
  await render();
  expect(document.activeElement).toBe(dialog());
  await click("Add text step");
  const operation = [...dialog().querySelectorAll("select")].find((element) => element.closest("label")?.textContent?.startsWith("Text operation"))!;
  const chooseOperation = (value: string) => act(async () => {
    operation.value = value;
    operation.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await chooseOperation("prepend");
  const textToAdd = [...dialog().querySelectorAll<HTMLInputElement>("input")].find((element) => element.closest("label")?.textContent?.startsWith("Text to add"))!;
  await field(textToAdd, "obsolete prefix");
  await chooseOperation("trim");
  await field(dialog().querySelector("textarea")!, "  <img src=x>  ");
  await click("Run workflow");
  expect(dialog().querySelector("[data-workflow-output]")?.textContent).toBe("<img src=x>");
  expect(dialog().querySelector("img")).toBeNull();
  expect(dialog().textContent).toContain("Input → Text step 1 → Output");
  await click("Save");
  const [saved] = loadWorkflows(localStorage);
  expect(saved?.workflow.nodes).toHaveLength(3);
  expect(localStorage.getItem(WORKFLOW_STORAGE_KEY)).not.toContain("<img");
  expect(localStorage.getItem(WORKFLOW_STORAGE_KEY)).not.toContain("obsolete prefix");

  await click("New workflow");
  expect(dialog().querySelector("[data-workflow-output]")).toBeNull();
  await act(async () => {
    const select = dialog().querySelector<HTMLSelectElement>('[aria-label="Saved workflows"]')!;
    select.value = saved!.id;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(dialog().textContent).toContain("Text step 1");
  expect(dialog().querySelector("textarea")?.value).toBe("");
  await act(async () => dialog().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(fetcher).not.toHaveBeenCalled();
});

it("imports a versioned definition as a draft and exports the definition without sample data", async () => {
  const url = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:workflow");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const link = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  await render();
  const imported = newWorkflow("A separate workflow");
  const picker = dialog().querySelector<HTMLInputElement>('input[type="file"]')!;
  await act(async () => {
    Object.defineProperty(picker, "files", { configurable: true, value: [new File([JSON.stringify(imported)], "example.json")] });
    picker.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await vi.waitFor(() => expect(dialog().textContent).toContain("Workflow imported as a new draft."));
  expect(loadWorkflows(localStorage)).toEqual([]);
  await field(dialog().querySelector("textarea")!, "Temporary input");
  await click("Export workflow");
  expect(link).toHaveBeenCalledOnce();
  const blob = url.mock.calls[0]![0] as Blob;
  expect(JSON.parse(await blob.text())).toEqual(imported);
});
