import { useSyncExternalStore } from "react";

export type MotionPreference = "system" | "reduce";

export const MOTION_PREFERENCE_KEY = "omb-motion-preference";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

let preference: MotionPreference = "system";
const preferenceListeners = new Set<() => void>();
const motionListeners = new Set<() => void>();
let stopWatchingMotion: (() => void) | undefined;

function preferenceStorage(): Storage | undefined {
  try {
    return globalThis.window?.localStorage;
  } catch {
    return undefined;
  }
}

function readPreference(): MotionPreference {
  try {
    return preferenceStorage()?.getItem(MOTION_PREFERENCE_KEY) === "reduce" ? "reduce" : "system";
  } catch {
    return "system";
  }
}

function applyPreference(next: MotionPreference): void {
  preference = next;
  const root = globalThis.document?.documentElement;
  if (next === "reduce") root?.setAttribute("data-reduced-motion", "true");
  else root?.removeAttribute("data-reduced-motion");
  for (const listener of preferenceListeners) listener();
}

export function setMotionPreference(next: MotionPreference): void {
  try {
    preferenceStorage()?.setItem(MOTION_PREFERENCE_KEY, next);
  } catch {
  }
  applyPreference(next);
}

export function startMotionPreference(): () => void {
  applyPreference(readPreference());
  const sync = (event: StorageEvent) => {
    if (event.key !== MOTION_PREFERENCE_KEY && event.key !== null) return;
    if (event.storageArea && event.storageArea !== preferenceStorage()) return;
    applyPreference(readPreference());
  };
  globalThis.window?.addEventListener("storage", sync);
  return () => globalThis.window?.removeEventListener("storage", sync);
}

function subscribePreference(listener: () => void): () => void {
  preferenceListeners.add(listener);
  return () => { preferenceListeners.delete(listener); };
}

const systemPreference = (): MotionPreference => "system";
export const useMotionPreference = () => useSyncExternalStore(subscribePreference, () => preference, systemPreference);

export function reducedMotion(doc = globalThis.document): boolean {
  if (doc?.documentElement?.dataset.reducedMotion === "true") return true;
  return (doc?.defaultView ?? globalThis.window)?.matchMedia?.(REDUCED_MOTION_QUERY).matches ?? false;
}

function watchMotion(): () => void {
  const notify = () => { for (const listener of motionListeners) listener(); };
  const media = globalThis.window?.matchMedia?.(REDUCED_MOTION_QUERY);
  media?.addEventListener?.("change", notify);
  const root = globalThis.document?.documentElement;
  const observer = root && typeof MutationObserver === "function" ? new MutationObserver(notify) : null;
  if (root) observer?.observe(root, { attributes: true, attributeFilter: ["data-reduced-motion"] });
  return () => {
    media?.removeEventListener?.("change", notify);
    observer?.disconnect();
  };
}

function subscribeMotion(listener: () => void): () => void {
  motionListeners.add(listener);
  stopWatchingMotion ??= watchMotion();
  return () => {
    motionListeners.delete(listener);
    if (motionListeners.size > 0) return;
    stopWatchingMotion?.();
    stopWatchingMotion = undefined;
  };
}

export const usePrefersReducedMotion = () => useSyncExternalStore(subscribeMotion, reducedMotion, () => false);
