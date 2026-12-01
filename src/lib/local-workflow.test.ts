import { describe, expect, it, vi } from "vitest";

import {
  appendWorkflowNode,
  decodeWorkflow,
  loadWorkflows,
  newWorkflow,
  removeWorkflowNode,
  runWorkflow,
  saveWorkflows,
  validateWorkflow,
  WORKFLOW_FILE_MAX,
  WORKFLOW_INPUT_MAX,
  WORKFLOW_NODES_MAX,
  WORKFLOW_SAVED_MAX,
  WORKFLOW_STORAGE_KEY,
  type LocalWorkflow,
} from "./local-workflow";

const branching: LocalWorkflow = {
  version: 1,
  name: "Flag urgent requests",
  nodes: [
    { id: "input", kind: "input" },
    { id: "uppercase", kind: "text", source: "input", operation: "uppercase", affix: "" },
    { id: "branch", kind: "match", source: "input", needle: "urgent", yes: "uppercase", no: "input" },
    { id: "output", kind: "output", source: "branch" },
  ],
};

describe("local workflow graphs", () => {
  it("returns text through the selected branch and leaves the other branch unevaluated", () => {
    expect(runWorkflow(branching, "an urgent request")).toEqual({
      ok: true, text: "AN URGENT REQUEST", steps: ["input", "uppercase", "branch", "output"],
    });
    expect(runWorkflow(branching, "an Urgent request")).toEqual({
      ok: true, text: "an Urgent request", steps: ["input", "branch", "output"],
    });
  });

  it("inserts and removes a text step in the output path while retaining connections", () => {
    const added = appendWorkflowNode(newWorkflow("Trim"), "text");
    const id = added.nodes.find((node) => node.kind === "text")!.id;
    expect(runWorkflow(added, "  text  ")).toMatchObject({ ok: true, text: "text" });
    expect(runWorkflow(removeWorkflowNode(added, id), "  text  ")).toMatchObject({ ok: true, text: "  text  " });
  });

  it("refuses loops even in a branch the run would skip", () => {
    const cycle: LocalWorkflow = {
      ...branching,
      nodes: [...branching.nodes, { id: "loop", kind: "text", source: "loop", operation: "trim", affix: "" }],
    };
    expect(runWorkflow(cycle, "ordinary")).toEqual({ ok: false, issue: "cycle" });
    expect(runWorkflow({ ...branching, nodes: branching.nodes.map((node) => node.kind === "text" ? { ...node, source: "branch" } : node) }, "ordinary"))
      .toEqual({ ok: false, issue: "cycle" });
  });

  it("rejects missing, duplicated, and forbidden sources without accepting unknown fields", () => {
    expect(validateWorkflow({ ...branching, nodes: [...branching.nodes, branching.nodes[0]] })).toMatchObject({ issue: "duplicate" });
    expect(validateWorkflow({ ...branching, nodes: branching.nodes.slice(1) })).toMatchObject({ issue: "terminals" });
    for (const source of ["missing", "output"]) {
      expect(validateWorkflow({ ...branching, nodes: branching.nodes.map((node) => node.kind === "text" ? { ...node, source } : node) }))
        .toMatchObject({ issue: "source" });
    }
    expect(decodeWorkflow(JSON.stringify({ ...branching, permissions: ["network"] }))).toMatchObject({ issue: "format" });
    expect(decodeWorkflow(JSON.stringify({ ...branching, nodes: [{ id: "run", kind: "script" }, ...branching.nodes] })))
      .toMatchObject({ issue: "format" });
    expect(decodeWorkflow(JSON.stringify({ ...branching, nodes: branching.nodes.map((node) => node.kind === "text" ? { ...node, affix: "unused text" } : node) })))
      .toMatchObject({ issue: "format" });
    expect(decodeWorkflow(JSON.stringify({ ...branching, version: 2 }))).toMatchObject({ issue: "format" });
    expect(decodeWorkflow("{")).toMatchObject({ issue: "format" });
  });

  it("bounds node count, imported bytes, and input size", () => {
    let graph = newWorkflow("Limit");
    for (let index = 0; index < WORKFLOW_NODES_MAX + 5; index += 1) graph = appendWorkflowNode(graph, "text");
    expect(graph.nodes).toHaveLength(WORKFLOW_NODES_MAX);
    expect(runWorkflow(graph, "x".repeat(WORKFLOW_INPUT_MAX + 1))).toEqual({ ok: false, issue: "size" });
    expect(decodeWorkflow(" ".repeat(WORKFLOW_FILE_MAX) + JSON.stringify(graph))).toMatchObject({ issue: "format" });
    expect(runWorkflow(newWorkflow("Exact text"), "<img src=https://example.test>").ok).toBe(true);
  });
});

describe("saved workflows", () => {
  const storage = () => {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: vi.fn((key: string, value: string) => { values.set(key, value); }),
    };
  };

  it("saves a versioned definition, reopens it, replaces it by ID, and removes it", () => {
    const store = storage();
    expect(loadWorkflows(store)).toEqual([]);
    expect(saveWorkflows(store, "one", branching)).toEqual([{ id: "one", workflow: branching }]);
    expect(loadWorkflows(store)).toEqual([{ id: "one", workflow: branching }]);
    expect(saveWorkflows(store, "one", { ...branching, name: "Different" })).toEqual([{ id: "one", workflow: { ...branching, name: "Different" } }]);
    expect(saveWorkflows(store, "one", null)).toEqual([]);
    expect(loadWorkflows(store)).toEqual([]);
  });

  it("preserves stored workflows when storage is corrupt or the save limit is reached", () => {
    const store = storage();
    for (let index = 0; index < WORKFLOW_SAVED_MAX; index += 1) saveWorkflows(store, `id-${index}`, branching);
    expect(() => saveWorkflows(store, "excess", branching)).toThrow("cannot save workflow");
    expect(loadWorkflows(store)).toHaveLength(WORKFLOW_SAVED_MAX);
    store.setItem(WORKFLOW_STORAGE_KEY, "{");
    expect(() => saveWorkflows(store, "one", branching)).toThrow();
    expect(store.getItem(WORKFLOW_STORAGE_KEY)).toBe("{");
  });
});
