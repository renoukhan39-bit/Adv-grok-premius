// @vitest-environment happy-dom
import { act, createElement, createRef } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ api: vi.fn(), dispatch: vi.fn() }));
vi.mock("@/state/store", async (original) => ({
  ...await original<typeof import("@/state/store")>(),
  api: fixture.api,
  useStore: () => ({ dispatch: fixture.dispatch }),
}));
vi.mock("./ReadyBotGallery", () => ({ ReadyBotGallery: () => null }));

import { TeamLibraryPanel } from "./TeamLibraryPanel";

it("previews a built-in team when the community catalog is unavailable and adds only after review", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const onImported = vi.fn();
  const createdBot = { id: "architect-1", name: "Architect" };
  const createdGroup = { id: "room-1", name: "Engineering workspace" };
  fixture.api.mockImplementation(async (path: string) => {
    if (path === "/api/team-library/catalog") throw new Error("Catalog is offline");
    if (path === "/api/org-library") return { organization: null, packages: [] };
    if (path === "/api/teams/import?mode=add") return { bots: [createdBot], groups: [createdGroup] };
    throw new Error(`Unexpected request ${path}`);
  });
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const panel = () => document.querySelector('[role="dialog"]')!;

  try {
    await act(async () => {
      root.render(createElement(TeamLibraryPanel, { onClose: vi.fn(), onImported, returnFocusRef: createRef<HTMLButtonElement>() }));
    });
    expect(panel().textContent).toContain("Catalog is offline");
    expect(panel().textContent).toContain("Built-in teams");
    expect(panel().querySelectorAll('[aria-labelledby="built-in-teams-title"] article')).toHaveLength(8);
    const choice = panel().querySelector<HTMLButtonElement>('[aria-label="Add Software development team"]');
    expect(choice).not.toBeNull();
    await act(async () => choice!.click());
    expect(panel().textContent).toContain("Architect");
    expect(panel().textContent).toContain("Backend developer");
    expect(panel().textContent).toContain("Engineering workspace");
    expect(fixture.api.mock.calls.map(([path]) => path).sort()).toEqual(["/api/org-library", "/api/team-library/catalog"]);
    const add = [...panel().querySelectorAll("button")].find((button) => button.textContent === "Add team");
    expect(add).toBeDefined();
    await act(async () => add!.click());
    const [, request] = fixture.api.mock.calls.find(([path]) => path === "/api/teams/import?mode=add")!;
    expect(request.method).toBe("POST");
    expect(JSON.parse(request.body)).toMatchObject({
      package: { id: "adv-software-development", requirements: { apps: [], capabilities: [] } },
    });
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "botAdded", bot: createdBot });
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "groupPatched", group: createdGroup });
    expect(onImported).toHaveBeenCalledWith({ name: "Software development team", members: 1 });
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
