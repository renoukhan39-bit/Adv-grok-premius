// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Window as HappyDomWindow } from "happy-dom";
import { MOTION_PREFERENCE_KEY, reducedMotion, setMotionPreference, startMotionPreference, usePrefersReducedMotion } from "@/lib/reduced-motion";
import { MotionPreferenceRow } from "./MotionPreferenceRow";

let host: HTMLDivElement, root: Root;
let osReduced: boolean;
let media: EventTarget;
let stop: (() => void) | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  osReduced = false;
  media = new EventTarget();
  Object.defineProperty(media, "matches", { get: () => osReduced });
  vi.spyOn(window, "matchMedia").mockReturnValue(media as MediaQueryList);
  window.localStorage.removeItem(MOTION_PREFERENCE_KEY);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  stop?.();
  stop = undefined;
  vi.restoreAllMocks();
  setMotionPreference("system");
  window.localStorage.removeItem(MOTION_PREFERENCE_KEY);
  host.remove();
  vi.unstubAllGlobals();
});

function Example() {
  const reduced = usePrefersReducedMotion();
  return createElement("div", null, createElement(MotionPreferenceRow), createElement("output", null, reduced ? "still" : "animated"));
}

const choice = () => host.querySelector<HTMLSelectElement>('select[aria-label="Motion"]')!;
const motion = () => host.querySelector("output")?.textContent;
const waitForMutations = () => (window as unknown as HappyDomWindow).happyDOM.waitUntilComplete();
const select = async (value: "system" | "reduce") => {
  await act(async () => {
    choice().value = value;
    choice().dispatchEvent(new Event("change", { bubbles: true }));
    await waitForMutations();
  });
};

it("updates mounted animations immediately and keeps the device's setting active in System", async () => {
  stop = startMotionPreference();
  await act(async () => root.render(createElement(Example)));
  expect(choice().value).toBe("system");
  expect(motion()).toBe("animated");

  await select("reduce");
  expect(window.localStorage.getItem(MOTION_PREFERENCE_KEY)).toBe("reduce");
  expect(document.documentElement.dataset.reducedMotion).toBe("true");
  expect(motion()).toBe("still");

  await act(async () => { osReduced = true; media.dispatchEvent(new Event("change")); });
  await select("system");
  expect(document.documentElement.dataset.reducedMotion).toBeUndefined();
  expect(motion()).toBe("still");

  await act(async () => { osReduced = false; media.dispatchEvent(new Event("change")); });
  expect(motion()).toBe("animated");
});

it("applies a saved selection before render and synchronizes changes from other tabs", async () => {
  window.localStorage.setItem(MOTION_PREFERENCE_KEY, "reduce");
  stop = startMotionPreference();
  expect(reducedMotion()).toBe(true);
  await act(async () => root.render(createElement(Example)));
  expect(choice().value).toBe("reduce");
  expect(motion()).toBe("still");

  await act(async () => {
    window.localStorage.setItem(MOTION_PREFERENCE_KEY, "example-invalid-value");
    window.dispatchEvent(new StorageEvent("storage", { key: MOTION_PREFERENCE_KEY, storageArea: window.localStorage }));
    await waitForMutations();
  });
  expect(choice().value).toBe("system");
  expect(motion()).toBe("animated");
});

it("keeps the setting available when storage is blocked", async () => {
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new Error("Storage is blocked"); });
  stop = startMotionPreference();
  await act(async () => root.render(createElement(Example)));
  expect(choice().value).toBe("system");
  await select("reduce");
  expect(choice().value).toBe("reduce");
  expect(motion()).toBe("still");
});
