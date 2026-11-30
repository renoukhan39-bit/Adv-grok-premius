import { useId, useState } from "react";
import { Lightbulb } from "lucide-react";
import type { InstanceInfo, ModelSelection } from "@/state/store";
import { engineDisplayName } from "@/lib/engine-name";
import { intlLocale, t } from "@/lib/i18n";
import { useEngineLimits } from "@/lib/limit-resets";
import { modelOptionLabel } from "@/lib/model-label";
import { recommendModel, RECOMMENDATION_GOALS, type RecommendationGoal } from "@/lib/model-recommendation";
import { MENU_ICON, MENU_ROW } from "./menu-recipe";
import { Select } from "./Select";

export function ModelRecommendation({ instances, selection, onPick }: {
  instances: readonly InstanceInfo[];
  selection: ModelSelection;
  onPick(instance: InstanceInfo, model: string): void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="flex min-h-0 flex-col">
      <button type="button" data-menu-row data-model-recommendation aria-expanded={open} aria-controls={open ? id : undefined}
        className={MENU_ROW} onClick={() => setOpen(!open)}>
        <Lightbulb size={16} className={MENU_ICON} aria-hidden="true" />
        <span className="min-w-0 truncate">{t("model.recommend.open")}</span>
      </button>
      {open && <RecommendationPanel id={id} instances={instances} selection={selection} onPick={onPick} />}
    </div>
  );
}

function RecommendationPanel({ id, instances, selection, onPick }: {
  id: string;
  instances: readonly InstanceInfo[];
  selection: ModelSelection;
  onPick(instance: InstanceInfo, model: string): void;
}) {
  const [goal, setGoal] = useState<RecommendationGoal>("ready");
  const limits = useEngineLimits();
  const candidate = recommendModel(instances, selection, goal, limits);
  const alreadySelected = candidate?.instance.instanceId === selection.instanceId && candidate.model.id === selection.model;
  return (
    <div id={id} className="min-h-0 max-h-[min(220px,35dvh)] space-y-2 overflow-y-auto p-2">
      <label className="flex flex-wrap items-center justify-between gap-1.5 text-[13px] leading-[18px] text-ink-secondary">
        {t("model.recommend.goal")}
        <Select size="sm" variant="quiet" value={goal} onChange={(event) => {
          const next = RECOMMENDATION_GOALS.find((value) => value === event.target.value);
          if (next) setGoal(next);
        }}>
          {RECOMMENDATION_GOALS.map((value) => <option key={value} value={value}>{t(`model.recommend.goal.${value}`)}</option>)}
        </Select>
      </label>
      <div role="status" className="space-y-0.5 text-[13px] leading-[18px]">
        {candidate ? (
          <>
            <p className="break-words font-medium text-ink">
              {[engineDisplayName(candidate.instance), candidate.model.provider, modelOptionLabel(candidate.model)].filter(Boolean).join(" · ")}
            </p>
            <p className="text-ink-secondary">{t(`model.recommend.reason.${goal}`, {
              count: new Intl.NumberFormat(intlLocale()).format(candidate.model.contextWindow ?? 0),
            })}</p>
          </>
        ) : <p className="text-ink-secondary">{t("model.recommend.empty")}</p>}
      </div>
      {candidate && (
        <button type="button" data-menu-row data-use-recommendation className="ui-button"
          disabled={alreadySelected} onClick={() => onPick(candidate.instance, candidate.model.id)}>
          {t(alreadySelected ? "model.recommend.selected" : "model.recommend.use")}
        </button>
      )}
    </div>
  );
}
