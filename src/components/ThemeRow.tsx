import { useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { SKINS, THEME_SKINS, applySkinChoice, readSkinChoice, subscribeSkin, type SkinChoice } from "@/lib/skins";
import { takeOffTheme } from "@/lib/theme/runtime";
import { SettingRow } from "./SettingsPrimitives";

const THEMES = [
  { choice: "system", label: "settings.theme.system" },
  { choice: THEME_SKINS.light, label: "settings.theme.light" },
  { choice: THEME_SKINS.dark, label: "settings.theme.dark" },
  { choice: "amoled", label: "settings.theme.amoled" },
] as const satisfies readonly { choice: SkinChoice; label: string }[];

export function useSkinChoice(): SkinChoice {
  return useSyncExternalStore(subscribeSkin, readSkinChoice, readSkinChoice);
}

export function ThemeRow({ simple = false }: { simple?: boolean }) {
  const choice = useSkinChoice();
  const selected = THEMES.findIndex((theme) => theme.choice === choice);
  const look = selected < 0 ? SKINS.find((skin) => skin.id === choice)?.name : undefined;
  const selectedStyle = simple ? "bg-ink/[0.12] text-ink" : "bg-raised text-ink shadow-sm";
  const choose = (next: SkinChoice) => {
    applySkinChoice(next);
    if (next === "amoled") takeOffTheme();
  };
  return (
    <SettingRow
      title={t(simple ? "settings.theme.lightOrDark" : "settings.theme.title")}
      subtitle={look ? t("settings.theme.look", { name: look }) : simple ? undefined : t("settings.theme.subtitle")}
    >
      <div role="radiogroup" aria-label={t(simple ? "settings.theme.lightOrDark" : "settings.theme.title")} className={simple ? "inline-flex h-7 rounded-full bg-ink/[0.06] p-0.5" : "inline-flex rounded-full bg-inset p-0.5"}>
        {THEMES.map((theme, index) => (
          <button
            key={theme.choice}
            type="button"
            role="radio"
            aria-checked={choice === theme.choice}
            tabIndex={index === Math.max(selected, 0) ? 0 : -1}
            onClick={() => choose(theme.choice)}
            onKeyDown={(event) => {
              const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
              const step = event.key === "ArrowDown" || event.key === (rtl ? "ArrowLeft" : "ArrowRight") ? 1
                : event.key === "ArrowUp" || event.key === (rtl ? "ArrowRight" : "ArrowLeft") ? -1 : 0;
              const next = event.key === "Home" ? 0 : event.key === "End" ? THEMES.length - 1
                : step ? (index + step + THEMES.length) % THEMES.length : -1;
              const option = THEMES[next];
              if (!option) return;
              event.preventDefault();
              choose(option.choice);
              event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button[role="radio"]')[next]?.focus();
            }}
            className={cn("rounded-full text-[13px] motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-focus",
              simple ? "h-6 px-2.5" : "px-3 py-1 font-medium",
              choice === theme.choice ? selectedStyle : "text-ink-secondary hover:text-ink")}
          >
            {t(simple && theme.choice === "system" ? "settings.simple.theme.system" : theme.label)}
          </button>
        ))}
      </div>
    </SettingRow>
  );
}
