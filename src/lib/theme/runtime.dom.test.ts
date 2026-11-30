// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ThemeFile } from "../../../shared/theme";
import { contrast, parseHex } from "./palette";

const values = new Map<string, string>();

beforeEach(() => {
  values.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.skin;
  delete document.documentElement.dataset.theme;
  document.documentElement.removeAttribute("style");
});

// The real skins set --code-color-scheme per skin; this stands in for them so paint() reads the worn skin's mode.
const skinModes = document.createElement("style");
skinModes.textContent = `
  :root[data-skin="daylight"] { --code-color-scheme: light; }
  :root[data-skin="midnight"] { --code-color-scheme: dark; }
  :root[data-skin="amoled"] { --code-color-scheme: dark; --color-app: #000000; --color-card: #363636; }
`;
document.head.append(skinModes);

async function wear(theme: ThemeFile, skinChoice: string) {
  values.set("omb-skin", skinChoice);
  const runtime = await import("./runtime");
  runtime.wearTheme({ id: "repro", theme });
  return document.documentElement.dataset.skin;
}

const appColor = () => document.documentElement.style.getPropertyValue("--color-app");

const bothModes = { light: { canvas: "#ffffff", accent: "#d97757" }, dark: { canvas: "#121212", accent: "#d97757" } };

it("follows the person's Light or dark choice when the theme has both a light and a dark block", async () => {
  expect(await wear({ name: "Repro", skin: "system", ...bothModes }, "midnight")).toBe("midnight");
  expect(appColor()).toBe("#121212");
  expect(await wear({ name: "Repro", skin: "midnight", ...bothModes }, "daylight")).toBe("daylight");
  expect(appColor()).toBe("#ffffff");
  expect(await wear({ name: "Repro", canvas: "#121212", ...bothModes }, "daylight")).toBe("daylight");
  expect(appColor()).toBe("#ffffff");
});

it("still wears the theme's own skin when it has no block for the other mode", async () => {
  expect(await wear({ name: "Night", skin: "midnight", dark: bothModes.dark }, "daylight")).toBe("midnight");
  expect(await wear({ name: "Night", canvas: "#121212" }, "daylight")).toBe("midnight");
  expect(await wear({ name: "Plain", accent: "#d97757" }, "midnight")).toBe("midnight");
  expect(await wear({ name: "Spooky", skin: "halloween", ...bothModes }, "daylight")).toBe("halloween");
});

it("follows the system's light or dark change while a theme with both blocks is worn", async () => {
  let dark = true;
  const onChange = new Set<() => void>();
  vi.stubGlobal("matchMedia", () => ({
    get matches() { return dark; },
    addEventListener: (_type: string, listener: () => void) => { onChange.add(listener); },
    removeEventListener: (_type: string, listener: () => void) => { onChange.delete(listener); },
  }));
  values.set("omb-theme", JSON.stringify({ id: "repro", theme: { name: "Repro", skin: "system", ...bothModes } }));
  const runtime = await import("./runtime");
  const skins = await import("../skins");
  runtime.startTheme();
  skins.applySkinChoice("system");
  expect(document.documentElement.dataset.skin).toBe("midnight");
  expect(appColor()).toBe("#121212");
  for (const [nowDark, skin, canvas] of [[false, "daylight", "#ffffff"], [true, "midnight", "#121212"]] as const) {
    dark = nowDark;
    for (const listener of onChange) listener();
    expect(document.documentElement.dataset.skin).toBe(skin);
    expect(appColor()).toBe(canvas);
  }
});

it("drops the interface tracking for a theme with its own font, and brings it back when the theme comes off", async () => {
  const root = document.documentElement;
  await wear({ name: "Serif", font: "Georgia, serif" }, "daylight");
  expect(root.style.getPropertyValue("--font-sans")).toBe("Georgia, serif");
  expect(root.style.getPropertyValue("--tracking-ui")).toBe("0");
  const runtime = await import("./runtime");
  runtime.wearTheme({ id: "plain", theme: { name: "Plain", accent: "#d97757" } });
  expect(root.style.getPropertyValue("--font-sans")).toBe("");
  expect(root.style.getPropertyValue("--tracking-ui")).toBe("");
});

it("restores a saved accent over AMOLED and accounts for the skin's card surface", async () => {
  const root = document.documentElement;
  await wear({ name: "Night", accent: "#000000" }, "amoled");
  const text = () => root.style.getPropertyValue("--color-accent-text");
  const previous = text();
  expect(contrast(parseHex(previous), parseHex("#363636"))).toBeGreaterThanOrEqual(4.5);
  expect(JSON.parse(values.get("omb-theme")!).theme.accent).toBe("#000000");

  vi.resetModules();
  root.removeAttribute("style");
  const runtime = await import("./runtime");
  runtime.startTheme();
  expect(text()).toBe(previous);
  runtime.wearTheme(null);
  expect(text()).toBe("");
  expect(document.documentElement.dataset.skin).toBe("amoled");
});
