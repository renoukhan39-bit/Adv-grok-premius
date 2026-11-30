// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { readSkinChoice } from "@/lib/skins";
import { ThemeRow } from "./ThemeRow";

it("moves focus and selection among display modes with arrow keys, Home and End", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.localStorage.setItem("omb-skin", "daylight");
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  try {
    act(() => root.render(createElement(ThemeRow)));
    const choices = [...host.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    const active = () => host.querySelector<HTMLButtonElement>('[role="radio"][tabindex="0"]')!;
    const key = (code: string) => act(() => { active().dispatchEvent(new KeyboardEvent("keydown", { key: code, bubbles: true })); });
    expect(active().textContent).toBe("Light");
    active().focus();
    key("End");
    expect(active().textContent).toBe("AMOLED");
    expect(active().getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(active());
    expect(document.documentElement.dataset.skin).toBe("amoled");
    expect(readSkinChoice()).toBe("amoled");
    expect(choices.filter((option) => option.tabIndex === 0)).toEqual([active()]);
    key("ArrowRight");
    expect(active().textContent).toBe("System");
    key("ArrowLeft");
    expect(active().textContent).toBe("AMOLED");
    key("Home");
    expect(readSkinChoice()).toBe("system");
  } finally {
    act(() => root.unmount());
    host.remove();
    window.localStorage.removeItem("omb-skin");
    delete document.documentElement.dataset.skin;
    vi.unstubAllGlobals();
  }
});
