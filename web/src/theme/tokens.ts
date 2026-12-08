// Tokens Light/Dark exactos de PotionColors.kt (app/ui …/theme/PotionColors.kt).
// La interfaz es neutra: el color lo ponen las mascotas; los estados siempre
// van con texto o forma. En web se exponen como variables CSS.
export interface ThemeTokens {
  bg: string;
  surface: string;
  surface2: string;
  surface3: string;
  fg: string;
  muted: string;
  border: string;
  primary: string;
  onPrimary: string;
  bubbleMe: string;
  onBubbleMe: string;
  ok: string;
  okBg: string;
  info: string;
  infoBg: string;
  warn: string;
  warnBg: string;
  warnFill: string;
  err: string;
  errBg: string;
  orange: string;
  focus: string;
  isDark: boolean;
}

export const Light: ThemeTokens = {
  bg: "#F3F4F6",
  surface: "#FFFFFF",
  surface2: "#ECEEF0",
  surface3: "#E0E2E5",
  fg: "#17181B",
  muted: "#585B61",
  border: "#DEE0E3",
  primary: "#0E0F12",
  onPrimary: "#FCFCFC",
  bubbleMe: "#17181B",
  onBubbleMe: "#F8F8F8",
  ok: "#137738",
  okBg: "#DCF7E1",
  info: "#145EC1",
  infoBg: "#E2F0FF",
  warn: "#8A5100",
  warnBg: "#FFEECB",
  warnFill: "#F2B036",
  err: "#BE2323",
  errBg: "#FFE9E5",
  orange: "#C2410C",
  focus: "#276ED2",
  isDark: false,
};

export const Dark: ThemeTokens = {
  bg: "#0B0C0E",
  surface: "#141517",
  surface2: "#1E1F22",
  surface3: "#2B2D30",
  fg: "#EDEEF1",
  muted: "#A1A5AB",
  border: "#26282B",
  primary: "#F1F2F4",
  onPrimary: "#0E0F12",
  bubbleMe: "#313337",
  onBubbleMe: "#F5F5F5",
  ok: "#6FD087",
  okBg: "#1A3520",
  info: "#7FB7FF",
  infoBg: "#1A2E4C",
  warn: "#F7C15F",
  warnBg: "#422B06",
  warnFill: "#F2B036",
  err: "#FF8880",
  errBg: "#4E201E",
  orange: "#FF9A52",
  focus: "#7FB7FF",
  isDark: true,
};

/** Aplica el tema al <html>: data-theme + variables --potion-*. */
export function applyTheme(root: HTMLElement, t: ThemeTokens): void {
  root.dataset.theme = t.isDark ? "dark" : "light";
  const vars: Array<[string, string]> = [
    ["bg", t.bg],
    ["surface", t.surface],
    ["surface2", t.surface2],
    ["surface3", t.surface3],
    ["fg", t.fg],
    ["muted", t.muted],
    ["border", t.border],
    ["primary", t.primary],
    ["on-primary", t.onPrimary],
    ["ok", t.ok],
    ["ok-bg", t.okBg],
    ["info", t.info],
    ["info-bg", t.infoBg],
    ["warn", t.warn],
    ["warn-bg", t.warnBg],
    ["warn-fill", t.warnFill],
    ["err", t.err],
    ["err-bg", t.errBg],
    ["orange", t.orange],
    ["focus", t.focus],
  ];
  for (const [k, v] of vars) root.style.setProperty(`--potion-${k}`, v);
}

/** Resuelve system/light/dark con el valor guardado en localStorage. */
export function resolveTheme(
  saved: string | null,
  systemDark: boolean,
): { mode: "system" | "light" | "dark"; tokens: ThemeTokens } {
  const mode = saved === "light" || saved === "dark" ? saved : "system";
  return { mode, tokens: mode === "system" ? (systemDark ? Dark : Light) : mode === "dark" ? Dark : Light };
}
