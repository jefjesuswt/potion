// Filtro de environment (selector-environment.md): una sola elección para
// sesiones y tablero; se recuerda en el dispositivo (localStorage).
// "all" = todos; "none" = chats sin carpeta; otro valor = ruta de environment.
import { create } from "zustand";
import { displayEnv } from "./types.ts";

export const ENV_ALL = "all";
export const ENV_NONE = "none";
const STORAGE_KEY = "potion_env";

export function loadEnvChoice(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? ENV_ALL;
  } catch {
    return ENV_ALL;
  }
}

interface EnvState {
  choice: string;
  choose: (env: string) => void;
  /** Si lo guardado ya no tiene sesiones ni tarjetas, sigue hasta elegir otro. */
  prune: (available: string[]) => void;
}

export const useEnvironment = create<EnvState>((set) => ({
  choice: loadEnvChoice(),
  choose: (choice) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, choice);
    } catch {
      /* dispositivo sin storage: se olvida al cerrar */
    }
    set({ choice });
  },
  prune: (available) =>
    set((s) => {
      if (s.choice === ENV_ALL || s.choice === ENV_NONE || available.includes(s.choice)) return s;
      return s;
    }),
}));

/** Opciones del selector: All, cada environment por updatedAt, y None si toca. */
export function envOptions(
  envs: { env: string | null; updatedAt: number }[],
): { value: string; label: string }[] {
  const latest = new Map<string, number>();
  let hasNone = false;
  for (const e of envs) {
    if (e.env === null) {
      hasNone = true;
      continue;
    }
    const prev = latest.get(e.env) ?? 0;
    if (e.updatedAt > prev) latest.set(e.env, e.updatedAt);
  }
  const ordered = [...latest.entries()].sort((a, b) => b[1] - a[1]).map(([env]) => env);
  const out = [{ value: ENV_ALL, label: "All environments" }];
  for (const env of ordered) out.push({ value: env, label: displayEnv(env) });
  if (hasNone) out.push({ value: ENV_NONE, label: "No environment" });
  return out;
}

/** true si la sesión pasa el filtro elegido. */
export function matchesEnv(env: string | null, choice: string): boolean {
  if (choice === ENV_ALL) return true;
  if (choice === ENV_NONE) return env === null;
  return env === choice;
}
