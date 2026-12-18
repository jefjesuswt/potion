// Preferencias de vista de Ajustes → General (ajustes.md «Dónde vive cada
// ajuste»): se guardan en el cliente, no en el hub. Tema (system/light/dark,
// la misma clave que lee main.tsx al arrancar) y «Reduce motion» (atributo en
// <html> que apaga animaciones y transiciones, como prefers-reduced-motion).
import { applyTheme, resolveTheme } from "../theme/tokens.ts";
import { bridge } from "../bridge/stub.ts";

export type ThemeMode = "system" | "light" | "dark";
const THEME_KEY = "potion_theme";
const MOTION_KEY = "potion_reduce_motion";

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function systemDark(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function themeMode(): ThemeMode {
  return resolveTheme(store()?.getItem(THEME_KEY) ?? null, false).mode;
}

export function setThemeMode(mode: ThemeMode, root: HTMLElement = document.documentElement): void {
  const s = store();
  if (mode === "system") s?.removeItem(THEME_KEY);
  else s?.setItem(THEME_KEY, mode);
  const { tokens } = resolveTheme(mode, systemDark());
  applyTheme(root, tokens);
  void bridge().set_theme?.(tokens.isDark).catch(() => undefined);
}

export function reduceMotion(): boolean {
  return store()?.getItem(MOTION_KEY) === "1";
}

export function applyReduceMotion(on: boolean, root: HTMLElement = document.documentElement): void {
  if (on) root.setAttribute("data-reduce-motion", "");
  else root.removeAttribute("data-reduce-motion");
}

export function setReduceMotion(on: boolean, root: HTMLElement = document.documentElement): void {
  const s = store();
  if (on) s?.setItem(MOTION_KEY, "1");
  else s?.removeItem(MOTION_KEY);
  applyReduceMotion(on, root);
}
