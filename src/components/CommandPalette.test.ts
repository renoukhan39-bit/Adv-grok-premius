// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bot, Group } from "@/state/store";

const fixture = vi.hoisted(() => ({ dispatch: vi.fn(), api: vi.fn() }));
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return {
    ...original,
    api: fixture.api,
    useStore: () => ({
      state: { ...original.initialState, bots: [bot], groups: [room], selectedId: bot.id },
      dispatch: fixture.dispatch,
    }),
  };
});

import { CommandPalette, openCommandPalette } from "./CommandPalette";

const bot: Bot = {
  id: "ime-bot", threadId: "ime-thread", name: "Shelby", title: "", description: "",
  color: "blue", notifications: false, unread: false, busy: false, messages: [], section: "",
  modelSelection: { instanceId: "claude", model: "fake" },
};
const room = { id: "ime-room", name: "设计评审", memberIds: [bot.id] } as unknown as Group;

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  fixture.api.mockReset().mockResolvedValue({ hits: [] });
  delete bot.yourAccess;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

function open() {
  flushSync(() => root.render(createElement(CommandPalette)));
  flushSync(() => openCommandPalette());
  return document.querySelector<HTMLInputElement>('[role="dialog"] input')!;
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  flushSync(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(target: EventTarget, key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  flushSync(() => target.dispatchEvent(event));
  return event;
}

const dialog = () => document.querySelector('[role="dialog"]');

describe("Command palette with an input method", () => {
  it.each([
    { name: "composition", init: { isComposing: true } },
    { name: "IME key code", init: { keyCode: 229 } },
  ])("does not open the top match on the Enter that belongs to the $name", ({ init }) => {
    const input = open();
    type(input, "she");
    press(input, "Enter", init);
    expect(fixture.dispatch).not.toHaveBeenCalled();
    expect(dialog()).not.toBeNull();
  });

  it("keeps the palette open when Escape only dismisses the candidate list", () => {
    const input = open();
    const onDocumentKey = vi.fn();
    document.addEventListener("keydown", onDocumentKey);
    type(input, "sheji");
    press(input, "Escape", { isComposing: true });
    document.removeEventListener("keydown", onDocumentKey);
    expect(dialog()).not.toBeNull();
    expect(onDocumentKey).not.toHaveBeenCalled();
  });

  it("opens the match on the Enter after the text is committed", () => {
    const input = open();
    type(input, "设计");
    press(input, "Enter");
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "select", id: room.id });
    expect(dialog()).toBeNull();
  });
});

describe("Command palette actions and accessibility", () => {
  it.each([{ ctrlKey: true }, { metaKey: true }])("opens with %j and restores focus when closed with Escape", (modifier) => {
    flushSync(() => root.render(createElement(CommandPalette)));
    const opener = document.createElement("button");
    host.append(opener);
    opener.focus();

    expect(press(opener, "k", modifier).defaultPrevented).toBe(true);
    const field = dialog()!.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    expect(document.activeElement).toBe(field);
    press(field, "k", { ...modifier, repeat: true });
    expect(dialog()).not.toBeNull();
    expect(press(field, "Escape").defaultPrevented).toBe(true);
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("cycles the active option and executes a command without leaving the search field", () => {
    const input = open();
    const selected = () => document.getElementById(input.getAttribute("aria-activedescendant")!);
    expect(document.getElementById(input.getAttribute("aria-controls")!)?.getAttribute("role")).toBe("listbox");
    expect(selected()?.textContent).toBe(bot.name);
    press(input, "End");
    expect(selected()?.textContent).toContain(room.name);
    press(input, "Home");
    expect(selected()?.textContent).toBe("Settings");
    press(input, "ArrowDown");
    expect(selected()?.getAttribute("aria-selected")).toBe("true");
    expect(selected()?.textContent).toBe("Keyboard shortcuts");
    expect(document.activeElement).toBe(input);
    press(input, "Enter");
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "toggleShortcuts", open: true });
    expect(dialog()).toBeNull();
  });

  it("traps Tab on the search field and close button", () => {
    const input = open();
    const close = dialog()!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!;
    expect(press(input, "Tab", { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(close);
    expect(press(close, "Tab").defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(close.matches('[tabindex="-1"]')).toBe(false);
    expect([...dialog()!.querySelectorAll('[role="option"]')].every((option) => option.getAttribute("tabindex") === "-1")).toBe(true);
    flushSync(() => close.click());
    expect(dialog()).toBeNull();
  });

  it("finds and starts a new conversation through the normal bot action", () => {
    const input = open();
    type(input, "new conversation");
    press(input, "Enter");
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "newTask", botId: bot.id });
  });

  it("still switches to a bot when searched by name", () => {
    const input = open();
    type(input, bot.name);
    expect(document.getElementById(input.getAttribute("aria-activedescendant")!)?.textContent).toBe(bot.name);
    press(input, "Enter");
    expect(fixture.dispatch).toHaveBeenCalledWith(expect.objectContaining({ id: bot.id, type: "select" }));
    expect(fixture.dispatch).not.toHaveBeenCalledWith({ type: "newTask", botId: bot.id });
  });

  it("does not offer a new conversation for a view-only bot", () => {
    bot.yourAccess = "view";
    const input = open();
    type(input, "new conversation");
    press(input, "Enter");
    expect(dialog()!.querySelectorAll('[role="option"]')).toHaveLength(0);
    expect(fixture.dispatch).not.toHaveBeenCalled();
  });

  it("retries a failed message search and exposes the successful results", async () => {
    fixture.api.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({
      hits: [{ threadId: "thread", messageId: "message", name: "Shelby", snippet: "Check the schedule", matchStart: 10, matchLength: 8 }],
    });
    const input = open();
    type(input, "schedule");
    expect(dialog()?.querySelector('[role="status"]')?.textContent).toBe("Searching…");
    await vi.waitFor(() => expect(dialog()?.querySelector('[role="status"]')?.textContent).toBe("Couldn’t search messages."));
    const retry = [...dialog()!.querySelectorAll("button")].find((button) => button.textContent === "Retry")!;
    flushSync(() => retry.click());
    expect(document.activeElement).toBe(input);
    await vi.waitFor(() => expect(dialog()?.querySelector('[role="option"] mark')?.textContent).toBe("schedule"));
    expect(fixture.api).toHaveBeenCalledTimes(2);
  });

  it("cancels in-flight searches when the query changes or the palette closes", async () => {
    fixture.api.mockImplementation(() => new Promise(() => {}));
    const input = open();
    type(input, "first");
    await vi.waitFor(() => expect(fixture.api).toHaveBeenCalledTimes(1));
    const first = fixture.api.mock.calls[0]![1].signal as AbortSignal;
    type(input, "second");
    expect(first.aborted).toBe(true);
    await vi.waitFor(() => expect(fixture.api).toHaveBeenCalledTimes(2));
    const second = fixture.api.mock.calls[1]![1].signal as AbortSignal;
    press(input, "Escape");
    expect(second.aborted).toBe(true);
  });
});
