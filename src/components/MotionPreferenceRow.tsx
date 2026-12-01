import { setMotionPreference, useMotionPreference } from "@/lib/reduced-motion";
import { t } from "@/lib/i18n";
import { Select } from "./Select";
import { SettingRow } from "./SettingsPrimitives";

export function MotionPreferenceRow() {
  const preference = useMotionPreference();
  const title = t("settings.appearance.motion");
  return (
    <SettingRow title={title}>
      <Select size="sm" value={preference} aria-label={title} onChange={(event) => {
        const next = event.target.value;
        if (next === "system" || next === "reduce") setMotionPreference(next);
      }}>
        <option value="system">{t("settings.theme.system")}</option>
        <option value="reduce">{t("settings.appearance.reduceMotion")}</option>
      </Select>
    </SettingRow>
  );
}
