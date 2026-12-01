import type { LooseRuntime } from "../protocol/index.ts";
import type { Persona } from "./persona.ts";

/** Nombres visibles de las personas implícitas para sesiones sueltas (una por runtime). */
export const LOOSE_RUNTIME_NAMES: Readonly<Record<LooseRuntime, string>> = {
  claude: "Claude Code",
  opencode: "opencode",
  agy: "Antigravity",
};

export const LOOSE_RUNTIMES = Object.keys(LOOSE_RUNTIME_NAMES) as LooseRuntime[];

export function loosePersonaId(runtime: LooseRuntime): string {
  return `loose-${runtime}`;
}

export function looseRuntimeOf(personaId: string): LooseRuntime | undefined {
  if (!personaId.startsWith("loose-")) return undefined;
  const rt = personaId.slice("loose-".length);
  return rt in LOOSE_RUNTIME_NAMES ? (rt as LooseRuntime) : undefined;
}

export function isLoosePersonaId(personaId: string): boolean {
  return looseRuntimeOf(personaId) !== undefined;
}

/**
 * Persona implícita en memoria para sesiones sueltas: no vive en disco y no lleva alma,
 * memoria, rol ni herramientas del hub. Usa el modelo por defecto del usuario en ese runtime.
 */
export function buildLoosePersona(runtime: LooseRuntime, model = "default"): Persona {
  return {
    id: loosePersonaId(runtime),
    name: LOOSE_RUNTIME_NAMES[runtime],
    role: "",
    runtime,
    model,
    permissionMode: "default",
    tools: { allow: [], deny: [] },
    maxTurns: 60,
    dir: "",
    memoryDir: "",
    soul: "",
    memoryIndex: "",
    loose: true,
  };
}
