import { useCallback, useEffect, useRef, useState } from "react";
import { aiSignInKey, type AiTestState } from "../../../shared/ai-ranking";
import { engineReady } from "@/components/EngineLibrary";
import type { ConnectAiPlace } from "@/lib/analytics-allowlist";
import { connectAiStep } from "@/lib/connect-ai-events";
import { welcomeAi } from "@/lib/onboarding";
import { api, type InstanceInfo } from "@/state/store";

type Answer = { ok?: boolean | null; error?: string; reason?: string } | undefined;
type Known = { state: AiTestState; error?: string; reason?: string };

const keyOf = (instance: InstanceInfo) => `${instance.instanceId}\n${aiSignInKey(instance.snapshot)}`;
/** As the new-bot default sees it: an AI that offers no model yet (OpenCode still listing them) can't run a bot. */
export const aiRuns = (instance: InstanceInfo) =>
  engineReady(instance) && Boolean(instance.models.default.trim() || instance.models.options.some((option) => option.id.trim()));

type Candidate = NonNullable<ReturnType<typeof welcomeAi<InstanceInfo>>>;
export type WelcomeAiNow = Omit<Candidate, "state"> & {
  state: AiTestState | "unchecked";
  /** The plain reason its test failed, when it gave one (signed out, a used-up limit…). */
  error?: string;
  /** The same failure as a word from a fixed list, for usage analytics. */
  reason?: string;
  /** Send one test message to this AI. */
  check?: () => void;
};

/** An explicit check sends one test message to the selected AI. Other connections only contribute their known status. */
export function useWelcomeAi(instances: readonly InstanceInfo[], enabled = true, chosen: string | null = null,
  place: ConnectAiPlace | null = null): WelcomeAiNow | null {
  const [answers, setAnswers] = useState<Record<string, Known>>({});
  const [lastAsked, setLastAsked] = useState<string | null>(null);
  const asked = useRef(new Set<string>());
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const ask = useCallback((instance: InstanceInfo) => {
    const key = keyOf(instance);
    if (asked.current.has(key)) return;
    asked.current.add(key);
    setAnswers((current) => ({ ...current, [key]: { state: "testing" } }));
    const { instanceId, driverKind } = instance;
    setLastAsked(instanceId);
    const started = Date.now();
    if (place) connectAiStep("test_started", place, { driverKind });
    void api<Answer>(`/api/instances/${encodeURIComponent(instanceId)}/check`, { method: "POST", body: "{}", timeoutMs: 120_000 })
      .then((answer): Known => answer?.ok === true ? { state: "passed" } : answer?.ok === false
        ? { state: "failed", ...(answer.error ? { error: answer.error } : {}), reason: answer.reason ?? "other" } : { state: "untestable" },
      (): Known => ({ state: "failed", reason: "other" }))
      .then((known) => {
        if (place && known.state !== "untestable") {
          connectAiStep(known.state === "passed" ? "test_ok" : "test_failed", place, { driverKind, seconds: (Date.now() - started) / 1000, reason: known.reason });
        }
        asked.current.delete(key);
        if (live.current) setAnswers((current) => ({ ...current, [key]: known }));
      });
  }, [place]);
  const known = (instance: InstanceInfo): Known | undefined => answers[keyOf(instance)]
    ?? (instance.aiTest ? { state: instance.aiTest, ...(instance.aiTestError ? { error: instance.aiTestError } : {}), ...(instance.aiTestReason ? { reason: instance.aiTestReason } : {}) }
      : undefined);
  const selected = instances.find((instance) => instance.instanceId === (chosen ?? lastAsked) && aiRuns(instance));
  const found = welcomeAi(selected ? [selected] : instances, aiRuns, (instance) => known(instance)?.state, (instance) => instance.instanceId === chosen);
  if (!found) return null;
  const status = known(found.instance);
  const state = status?.state ?? "unchecked";
  return {
    ...found,
    state,
    ...(status?.error ? { error: status.error } : {}),
    ...(status?.reason ? { reason: status.reason } : {}),
    ...(enabled && (state === "failed" || state === "unchecked") ? { check: () => ask(found.instance) } : {}),
  };
}
