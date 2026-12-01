import { useId, useMemo, useRef, useState } from "react";
import { ArrowRight, GitBranch, LogIn, LogOut, Type, X } from "lucide-react";

import { useModalDialog } from "@/hooks/use-modal-dialog";
import { downloadFile } from "@/lib/download-file";
import { t } from "@/lib/i18n";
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
  WORKFLOW_NAME_MAX,
  WORKFLOW_NODES_MAX,
  WORKFLOW_OPERATIONS,
  WORKFLOW_SAVED_MAX,
  WORKFLOW_VALUE_MAX,
  type LocalWorkflow,
  type SavedWorkflow,
  type WorkflowNode,
} from "@/lib/local-workflow";
import { randomUuid } from "@/lib/random-uuid";
import { Layer } from "../Layer";
import { Select } from "../Select";

const fieldClass = "w-full rounded-lg border border-hairline bg-inset p-2 text-[14px] leading-5 text-ink focus-visible:outline-2 focus-visible:outline-focus";
const nodeIcons = { input: LogIn, text: Type, match: GitBranch, output: LogOut };

function nodeNames(nodes: WorkflowNode[]): Map<string, string> {
  const counts = { text: 0, match: 0 };
  return new Map(nodes.map((node) => [
    node.id,
    node.kind === "input" || node.kind === "output" ? t(`workflows.node.${node.kind}`)
      : t(`workflows.node.${node.kind}`, { number: ++counts[node.kind] }),
  ]));
}

function WorkflowCard({ node, nodes, names, update, remove }: {
  node: WorkflowNode;
  nodes: WorkflowNode[];
  names: Map<string, string>;
  update: (node: WorkflowNode) => void;
  remove: () => void;
}) {
  const title = names.get(node.id)!;
  const titleId = useId();
  const Icon = nodeIcons[node.kind];
  const link = (label: string, source: string, connect: (id: string) => void) => (
    <label className="flex min-w-0 flex-col gap-1 text-[13px] text-ink">
      <span className="flex items-center gap-1"><ArrowRight size={13} aria-hidden="true" />{label}</span>
      <Select aria-label={`${title} · ${label}`} value={source} onChange={(event) => connect(event.target.value)} size="sm">
        <option value="">{t("workflows.chooseSource")}</option>
        {nodes.filter((candidate) => candidate.id !== node.id && candidate.kind !== "output").map((candidate) => (
          <option key={candidate.id} value={candidate.id}>{names.get(candidate.id)}</option>
        ))}
      </Select>
    </label>
  );
  return (
    <li aria-labelledby={titleId} className="flex min-w-0 flex-col gap-3 rounded-xl border border-hairline bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 id={titleId} className="flex min-w-0 items-center gap-2 text-[14px] font-semibold">
          <Icon size={15} aria-hidden="true" />{title}
        </h3>
        {(node.kind === "text" || node.kind === "match") && (
          <button type="button" onClick={remove} aria-label={t("workflows.removeNode", { node: title })} title={t("workflows.removeNode", { node: title })} className="ui-icon-button size-7">
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      {node.kind === "input" ? <p className="text-[13px] text-ink-secondary">{t("workflows.inputHint")}</p>
        : link(t("workflows.source"), node.source, (source) => update({ ...node, source }))}
      {node.kind === "text" && (
        <>
          <label className="flex min-w-0 flex-col gap-1 text-[13px]">
            {t("workflows.operation")}
            <Select value={node.operation} onChange={(event) => {
              const operation = WORKFLOW_OPERATIONS.find((item) => item === event.target.value);
              if (operation) update({ ...node, operation, affix: operation === "append" || operation === "prepend" ? node.affix : "" });
            }} size="sm">
              {WORKFLOW_OPERATIONS.map((item) => <option key={item} value={item}>{t(`workflows.operation.${item}`)}</option>)}
            </Select>
          </label>
          {(node.operation === "prepend" || node.operation === "append") && <label className="flex flex-col gap-1 text-[13px]">
            {t("workflows.affix")}
            <input value={node.affix} maxLength={WORKFLOW_VALUE_MAX} onChange={(event) => update({ ...node, affix: event.target.value })} className={fieldClass} />
          </label>}
        </>
      )}
      {node.kind === "match" && (
        <>
          <label className="flex flex-col gap-1 text-[13px]">
            {t("workflows.needle")}
            <input placeholder={t("workflows.needlePlaceholder")} value={node.needle} maxLength={WORKFLOW_VALUE_MAX}
              onChange={(event) => update({ ...node, needle: event.target.value })} className={fieldClass} />
          </label>
          {link(t("workflows.matchYes"), node.yes, (yes) => update({ ...node, yes }))}
          {link(t("workflows.matchNo"), node.no, (no) => update({ ...node, no }))}
        </>
      )}
    </li>
  );
}

function initialWorkflows(): { saved: SavedWorkflow[]; problem: boolean } {
  try {
    return { saved: loadWorkflows(localStorage), problem: false };
  } catch {
    return { saved: [], problem: true };
  }
}

export default function WorkflowBuilder({ onClose }: { onClose: () => void }) {
  const [library, setLibrary] = useState(initialWorkflows);
  const [draft, setDraft] = useState(() => newWorkflow(t("workflows.untitled")));
  const [selected, setSelected] = useState("");
  const [input, setInput] = useState("");
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReturnType<typeof runWorkflow> | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useModalDialog(dialog, onClose);

  const names = useMemo(() => nodeNames(draft.nodes), [draft.nodes]);
  const valid = useMemo(() => validateWorkflow(draft), [draft]);
  const full = !selected && library.saved.length >= WORKFLOW_SAVED_MAX;

  const change = (next: LocalWorkflow) => {
    setDraft(next);
    setError("");
    setNotice("");
    setResult(null);
  };
  const edit = (entry?: SavedWorkflow) => {
    change(entry?.workflow ?? newWorkflow(t("workflows.untitled")));
    setSelected(entry?.id ?? "");
    setInput("");
  };
  const persist = (remove = false) => {
    const id = selected || randomUuid();
    try {
      const saved = saveWorkflows(localStorage, id, remove ? null : draft);
      setLibrary({ saved, problem: false });
      setSelected(remove ? "" : id);
      setError("");
      setNotice(t(remove ? "workflows.removed" : "common.saved"));
    } catch {
      setError(t("workflows.saveFailed"));
    }
  };
  const importFile = async (file: File) => {
    setImporting(true);
    try {
      if (file.size > WORKFLOW_FILE_MAX) throw new Error("workflow file limit");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      const imported = decodeWorkflow(text);
      if (!imported.ok) { setError(t(`workflows.issue.${imported.issue}`)); return; }
      edit({ id: "", workflow: imported.workflow });
      setNotice(t("workflows.imported"));
    } catch {
      setError(t("workflows.importFailed"));
    } finally {
      setImporting(false);
    }
  };
  const exportFile = () => {
    if (!valid.ok) return;
    try {
      const stem = valid.workflow.name.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "workflow";
      downloadFile(`${stem}.workflow.json`, new Blob([JSON.stringify(valid.workflow)], { type: "application/json" }));
      setError("");
    } catch {
      setError(t("workflows.exportFailed"));
    }
  };

  return (
    <Layer modal>
      <div className="ui-scrim fixed inset-0 z-50 grid place-items-center p-4" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
        <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId}
          className="ui-modal max-h-[90dvh] w-full max-w-[860px] overflow-y-auto p-4 text-ink">
          <div className="flex items-center justify-between gap-3">
            <h2 id={titleId} className="text-[20px] font-semibold tracking-[-0.01em]">{t("workflows.title")}</h2>
            <button type="button" className="ui-icon-button size-8" aria-label={t("common.close")} onClick={onClose}><X size={16} aria-hidden="true" /></button>
          </div>
          <p id={descriptionId} className="my-3 text-[13px] text-ink-secondary">{t("workflows.local")}</p>
          <fieldset disabled={importing} className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Select aria-label={t("workflows.saved")} value={selected} onChange={(event) => edit(library.saved.find((entry) => entry.id === event.target.value))} size="sm" className="min-w-[160px]">
                <option value="">{t("workflows.unsaved")}</option>
                {library.saved.map((entry) => <option key={entry.id} value={entry.id}>{entry.workflow.name}</option>)}
              </Select>
              <button type="button" className="ui-button" onClick={() => edit()}>{t("workflows.new")}</button>
              <button type="button" className="ui-button" onClick={() => picker.current?.click()}>{t("workflows.import")}</button>
              <input ref={picker} type="file" aria-label={t("workflows.import")} accept="application/json,.json" hidden onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void importFile(file);
              }} />
              <button type="button" className="ui-button" disabled={!valid.ok} onClick={exportFile}>{t("workflows.export")}</button>
              {selected && <button type="button" className="ui-button text-danger" onClick={() => persist(true)}>{t("workflows.removeSaved")}</button>}
            </div>
            <label className="flex flex-col gap-1 text-[13px]">
              {t("workflows.name")}
              <input value={draft.name} maxLength={WORKFLOW_NAME_MAX} onChange={(event) => change({ ...draft, name: event.target.value })} className={fieldClass} />
            </label>
            <ul aria-label={t("workflows.nodes")} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {draft.nodes.map((node) => <WorkflowCard key={node.id} node={node} nodes={draft.nodes} names={names}
                update={(next) => change({ ...draft, nodes: draft.nodes.map((current) => current.id === node.id ? next : current) })}
                remove={() => change(removeWorkflowNode(draft, node.id))} />)}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="ui-button" disabled={draft.nodes.length >= WORKFLOW_NODES_MAX} onClick={() => change(appendWorkflowNode(draft, "text"))}>{t("workflows.addText")}</button>
              <button type="button" className="ui-button" disabled={draft.nodes.length >= WORKFLOW_NODES_MAX} onClick={() => change(appendWorkflowNode(draft, "match"))}>{t("workflows.addMatch")}</button>
              <button type="button" className="ui-button ms-auto" disabled={!valid.ok || full || library.problem} onClick={() => persist()}>{t("common.save")}</button>
            </div>
            {!valid.ok && <p role="status" className="text-[13px] text-ink-secondary">{t(`workflows.issue.${valid.issue}`)}</p>}
            {full && <p role="status" className="text-[13px] text-ink-secondary">{t("workflows.savedLimit", { count: WORKFLOW_SAVED_MAX })}</p>}
            {library.problem && <p role="alert" className="text-[13px] text-danger">{t("workflows.storageFailed")}</p>}
            {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
            {notice && <p role="status" className="text-[13px] text-ink-secondary">{notice}</p>}
            <label className="flex flex-col gap-1 text-[13px]">
              {t("workflows.testInput")}
              <textarea value={input} maxLength={WORKFLOW_INPUT_MAX} rows={3} onChange={(event) => { setInput(event.target.value); setResult(null); }}
                className={`${fieldClass} resize-y`} />
            </label>
            <button type="button" className="ui-button ui-button-primary self-end" disabled={!valid.ok} onClick={() => setResult(runWorkflow(draft, input))}>{t("workflows.run")}</button>
            <div aria-live="polite">
              {result && (result.ok
                ? <section aria-label={t("workflows.result")} className="min-w-0 rounded-xl border border-hairline bg-card p-3">
                  <h3 className="text-[14px] font-semibold">{t("workflows.result")}</h3>
                  <pre data-workflow-output="" className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap break-words text-[13px]">{result.text || t("workflows.emptyOutput")}</pre>
                  <p className="mt-2 text-[12px] text-ink-secondary">{result.steps.map((step) => names.get(step)).join(" → ")}</p>
                </section>
                : <p role="alert" className="text-[13px] text-danger">{t(`workflows.issue.${result.issue}`)}</p>)}
            </div>
          </fieldset>
        </div>
      </div>
    </Layer>
  );
}
