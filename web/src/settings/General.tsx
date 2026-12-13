// Ajustes → General (SettingsSections.kt GeneralSection): Appearance con tema
// (System/Light/Dark, se aplica al momento), Reduce motion e idioma (solo
// inglés por ahora); Coming soon con los atajos de teclado. «Playful mode» no
// está: las mascotas de la web aún no reaccionan, y no ponemos controles muertos.
import { useState, type ReactElement } from "react";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { Chip } from "../kit/Chip.tsx";
import { PageSection, SettingChoices, SettingRow, SettingSelect, SettingSwitch } from "../kit/Page.tsx";
import { reduceMotion, setReduceMotion, setThemeMode, themeMode, type ThemeMode } from "./appearance.ts";
import "./settings.css";

const THEMES: Array<{ value: ThemeMode; label: string }> = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export function SettingsGeneral(): ReactElement {
  const [theme, setTheme] = useState<ThemeMode>(() => themeMode());
  const [motion, setMotion] = useState(() => reduceMotion());
  return (
    <main data-testid="settings_section_general" className="settings-page">
      <ScreenHeader title="General" back="/settings" />
      <PageSection title="Appearance">
        <SettingRow label="Theme" detail="Light, dark or the same as your system">
          <SettingChoices
            label="Theme"
            tagPrefix="theme_choice"
            options={THEMES}
            selected={theme}
            onSelect={(m) => {
              setTheme(m);
              setThemeMode(m);
            }}
          />
        </SettingRow>
        <SettingRow label="Reduce motion" detail="Softer breathing, no bounces or idle gestures">
          <SettingSwitch
            label="Reduce motion"
            testid="reduce_motion_toggle"
            checked={motion}
            onChange={(on) => {
              setMotion(on);
              setReduceMotion(on);
            }}
          />
        </SettingRow>
        <SettingRow label="Language" detail="The app is in English for now">
          <SettingSelect value="English" testid="settings_language" />
        </SettingRow>
      </PageSection>
      <PageSection title="Coming soon">
        <SettingRow label="Keyboard shortcuts">
          <Chip tone="info" text="Soon" testid="settings_soon_shortcuts" />
        </SettingRow>
      </PageSection>
    </main>
  );
}
