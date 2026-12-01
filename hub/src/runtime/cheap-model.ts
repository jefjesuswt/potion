import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Persona } from "../personas/persona.ts";
import { settingsFor } from "../sessions/session-service.ts";
import type { AgentRuntime } from "./agent-runtime.ts";
import { runOnce } from "./run-once.ts";
import type { RuntimeRegistry } from "./runtime-registry.ts";

/** Un modelo ligero para tareas auxiliares del hub (títulos, reflect). */
/** Prefijo de las carpetas temporales de los turnos auxiliares (títulos, resúmenes): no son conversaciones del usuario. */
export const AUX_DIR_PREFIX = "potion-aux-";

export type CheapModel = { runtime: string; model: string };

/**
 * Orden de la cadena: un modelo gratis de opencode, el Gemini "hydrogen" de agy y Haiku.
 * Si un runtime no está instalado o el modelo falla, se pasa al siguiente.
 */
export const DEFAULT_CHEAP_MODELS: CheapModel[] = [
  { runtime: "opencode", model: "free" },
  { runtime: "agy", model: "hydrogen" },
  { runtime: "claude", model: "haiku" },
];

/** Pregunta una vez a un modelo y devuelve su texto ("" si falló). */
export type AskModel = (runtime: AgentRuntime, runtimeName: string, model: string, prompt: string) => Promise<string>;

/** Recorre la cadena de modelos ligeros y devuelve el primer resultado aceptado por `parse`. */
export async function askCheapModel<T>(
  runtimes: Pick<RuntimeRegistry, "find">,
  prompt: string,
  opts: { models?: CheapModel[]; ask?: AskModel; parse: (raw: string) => T | undefined },
): Promise<T | undefined> {
  const ask = opts.ask ?? askOnce;
  for (const c of opts.models ?? DEFAULT_CHEAP_MODELS) {
    const runtime = runtimes.find(c.runtime);
    const model = runtime && (await resolveModel(runtime, c.model));
    if (!runtime || !model) continue;
    const raw = await ask(runtime, c.runtime, model, prompt).catch(() => "");
    if (!raw) continue;
    const parsed = opts.parse(raw);
    if (parsed !== undefined) return parsed;
  }
  return undefined;
}

/** El id exacto si el runtime lo lista; si no, el primero que contenga el trozo; sin lista, tal cual (alias como "haiku"). */
async function resolveModel(runtime: AgentRuntime, want: string): Promise<string | undefined> {
  if (!runtime.listModels) return want;
  const models = (await runtime.listModels().catch(() => [])).map((m) => m.value);
  return models.find((m) => m === want) ?? models.find((m) => m.toLowerCase().includes(want.toLowerCase()));
}

/** Un turno aislado en una carpeta vacía, sin herramientas útiles ni memoria: solo el texto. */
const askOnce: AskModel = async (runtime, runtimeName, model, prompt) => {
  const dir = mkdtempSync(join(tmpdir(), AUX_DIR_PREFIX));
  const persona = {
    id: "aux", name: "Aux", role: "worker", runtime: runtimeName, model, permissionMode: "default",
    tools: { allow: [], deny: [] }, maxTurns: 1, reflect: false, dir, memoryDir: join(dir, ".memory"), soul: "", memoryIndex: "",
  } as Persona;
  const r = await runOnce(runtime, { persona, projectDir: dir, settings: settingsFor(persona), systemPromptAppend: "", hubTools: [] }, prompt, { timeoutMs: 45_000 });
  return r.outcome === "success" ? r.text : "";
};
