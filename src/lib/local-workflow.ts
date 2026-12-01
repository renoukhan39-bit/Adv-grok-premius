import { z } from "zod";
import { randomUuid } from "./random-uuid";

export const WORKFLOW_NODES_MAX = 24;
export const WORKFLOW_NAME_MAX = 80;
export const WORKFLOW_VALUE_MAX = 1024;
export const WORKFLOW_INPUT_MAX = 16 * 1024;
export const WORKFLOW_FILE_MAX = 128 * 1024;
export const WORKFLOW_SAVED_MAX = 12;
export const WORKFLOW_STORAGE_KEY = "omb.localWorkflows";
const OUTPUT_MAX = 64 * 1024;

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const actions = ["uppercase", "trim", "prepend", "append"] as const;
const operations = z.enum(actions);
const schema = z.strictObject({
  version: z.literal(1),
  name: z.string().trim().min(1).max(WORKFLOW_NAME_MAX),
  nodes: z.array(z.discriminatedUnion("kind", [
    z.strictObject({ id, kind: z.literal("input") }),
    z.strictObject({ id, kind: z.literal("text"), source: id, operation: operations, affix: z.string().max(WORKFLOW_VALUE_MAX) })
      .refine(({ operation, affix }) => !affix || operation === "prepend" || operation === "append"),
    z.strictObject({ id, kind: z.literal("match"), source: id, needle: z.string().min(1).max(WORKFLOW_VALUE_MAX), yes: id, no: id }),
    z.strictObject({ id, kind: z.literal("output"), source: id }),
  ])).min(2).max(WORKFLOW_NODES_MAX),
});

export const WORKFLOW_OPERATIONS = actions;
export type LocalWorkflow = z.infer<typeof schema>;
export type WorkflowNode = LocalWorkflow["nodes"][number];
export type WorkflowIssue = "format" | "terminals" | "duplicate" | "source" | "cycle";
type Plan = { ok: true; workflow: LocalWorkflow; nodes: Map<string, WorkflowNode>; output: string }
  | { ok: false; issue: WorkflowIssue };

const dependencies = (node: WorkflowNode): string[] => {
  switch (node.kind) {
    case "input": return [];
    case "match": return [node.source, node.yes, node.no];
    default: return [node.source];
  }
};

export function validateWorkflow(raw: unknown): Plan {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { ok: false, issue: "format" };
  const workflow = parsed.data;
  if (new TextEncoder().encode(JSON.stringify(workflow)).length > WORKFLOW_FILE_MAX) return { ok: false, issue: "format" };
  const nodes = new Map(workflow.nodes.map((node) => [node.id, node]));
  if (nodes.size !== workflow.nodes.length) return { ok: false, issue: "duplicate" };
  const inputs = workflow.nodes.filter((node) => node.kind === "input");
  const outputs = workflow.nodes.filter((node) => node.kind === "output");
  if (inputs.length !== 1 || outputs.length !== 1) return { ok: false, issue: "terminals" };
  if (workflow.nodes.some((node) => dependencies(node).some((dependency) => !nodes.has(dependency) || nodes.get(dependency)?.kind === "output"))) {
    return { ok: false, issue: "source" };
  }
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const cycleFrom = (key: string): boolean => {
    if (visiting.has(key)) return true;
    if (visited.has(key)) return false;
    visiting.add(key);
    if (dependencies(nodes.get(key)!).some(cycleFrom)) return true;
    visiting.delete(key);
    visited.add(key);
    return false;
  };
  if (workflow.nodes.some((node) => cycleFrom(node.id))) return { ok: false, issue: "cycle" };
  return { ok: true, workflow, nodes, output: outputs[0]!.id };
}

export function newWorkflow(name: string): LocalWorkflow {
  return {
    version: 1, name,
    nodes: [{ id: "input", kind: "input" }, { id: "output", kind: "output", source: "input" }],
  };
}

export function appendWorkflowNode(workflow: LocalWorkflow, kind: "text" | "match"): LocalWorkflow {
  if (workflow.nodes.length >= WORKFLOW_NODES_MAX) return workflow;
  const input = workflow.nodes.find((node) => node.kind === "input");
  const output = workflow.nodes.find((node) => node.kind === "output");
  if (!input || !output) return workflow;
  const id = randomUuid();
  const node: WorkflowNode = kind === "match"
    ? { id, kind, source: input.id, needle: "", yes: output.source, no: input.id }
    : { id, kind, source: output.source, operation: "trim", affix: "" };
  return {
    ...workflow,
    nodes: workflow.nodes.flatMap((current) => current === output ? [node, { ...output, source: id }] : [current]),
  };
}

export function removeWorkflowNode(workflow: LocalWorkflow, id: string): LocalWorkflow {
  const removed = workflow.nodes.find((node) => node.id === id);
  if (!removed || removed.kind === "input" || removed.kind === "output") return workflow;
  const without = (source: string) => source === id ? removed.source : source;
  const nodes = workflow.nodes.filter((node) => node.id !== id).map((node): WorkflowNode => {
    if (node.kind === "input") return node;
    const source = without(node.source);
    if (node.kind === "match") return { ...node, source, yes: without(node.yes), no: without(node.no) };
    return { ...node, source };
  });
  return { ...workflow, nodes };
}

export function runWorkflow(raw: unknown, input: string): { ok: true; text: string; steps: string[] }
  | { ok: false; issue: WorkflowIssue | "size" } {
  const plan = validateWorkflow(raw);
  if (!plan.ok) return plan;
  if (input.length > WORKFLOW_INPUT_MAX) return { ok: false, issue: "size" };
  const values = new Map<string, string>();
  const read = (key: string): string => {
    const cached = values.get(key);
    if (cached !== undefined) return cached;
    const node = plan.nodes.get(key)!;
    let value: string;
    if (node.kind === "input") value = input;
    else {
      const source = read(node.source);
      if (node.kind === "match") value = read(source.includes(node.needle) ? node.yes : node.no);
      else if (node.kind === "output") value = source;
      else {
        switch (node.operation) {
          case "uppercase": value = source.toUpperCase(); break;
          case "trim": value = source.trim(); break;
          case "prepend": value = node.affix + source; break;
          case "append": value = source + node.affix;
        }
      }
    }
    if (value.length > OUTPUT_MAX) throw new RangeError("workflow output limit");
    values.set(key, value);
    return value;
  };
  try {
    return { ok: true, text: read(plan.output), steps: [...values.keys()] };
  } catch (error) {
    if (error instanceof RangeError) return { ok: false, issue: "size" };
    throw error;
  }
}

export function decodeWorkflow(text: string): Plan {
  if (new TextEncoder().encode(text).length > WORKFLOW_FILE_MAX) return { ok: false, issue: "format" };
  try {
    return validateWorkflow(JSON.parse(text));
  } catch {
    return { ok: false, issue: "format" };
  }
}

export type SavedWorkflow = { id: string; workflow: LocalWorkflow };
type WorkflowStorage = Pick<Storage, "getItem" | "setItem">;
const savedSchema = z.strictObject({
  version: z.literal(1),
  workflows: z.array(z.strictObject({ id, workflow: schema })).max(WORKFLOW_SAVED_MAX),
});

export function loadWorkflows(storage: WorkflowStorage): SavedWorkflow[] {
  const text = storage.getItem(WORKFLOW_STORAGE_KEY);
  if (text === null) return [];
  if (text.length > (WORKFLOW_FILE_MAX + 512) * WORKFLOW_SAVED_MAX) throw new Error("workflow storage limit");
  const parsed = savedSchema.parse(JSON.parse(text));
  if (new Set(parsed.workflows.map((item) => item.id)).size !== parsed.workflows.length ||
    parsed.workflows.some(({ workflow }) => !validateWorkflow(workflow).ok)) throw new Error("invalid saved workflows");
  return parsed.workflows;
}

export function saveWorkflows(storage: WorkflowStorage, key: string, workflow: LocalWorkflow | null): SavedWorkflow[] {
  if (!id.safeParse(key).success) throw new Error("invalid workflow ID");
  const saved = loadWorkflows(storage);
  const rest = saved.filter((item) => item.id !== key);
  if (!workflow) {
    storage.setItem(WORKFLOW_STORAGE_KEY, JSON.stringify({ version: 1, workflows: rest }));
    return rest;
  }
  const checked = validateWorkflow(workflow);
  if (!checked.ok || rest.length >= WORKFLOW_SAVED_MAX) throw new Error("cannot save workflow");
  const workflows = [{ id: key, workflow: checked.workflow }, ...rest];
  storage.setItem(WORKFLOW_STORAGE_KEY, JSON.stringify({ version: 1, workflows }));
  return workflows;
}
