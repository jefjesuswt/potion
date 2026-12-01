import type { EffortLevel, ModelOption, SessionSettings } from "../../protocol/index.ts";

const AGY_EFFORTS: EffortLevel[] = ["low", "medium", "high", "xhigh", "max"];
const BUILTIN_EFFORT_SUFFIX = /-(low|medium|high|xhigh|max)$/i;
// En terminal, agy alinea con espacios; sin terminal (como lo lanza el hub), separa con un tabulador.
const MODEL_LINE = /^([a-z0-9][a-z0-9._-]+)(?:\t|\s{2,})\s*(.+)$/i;

/**
 * Parsea la salida de `agy models`: limpia el spinner (`\r...`), extrae `<id>  <Nombre>`,
 * pone primero los modelos de Gemini y evita duplicar el selector de esfuerzo cuando el propio ID
 * ya incluye el nivel (`gemini-4-neon-high`).
 */
export function parseAgyModels(out: string): ModelOption[] {
  const seen = new Set<string>();
  const gemini: ModelOption[] = [];
  const other: ModelOption[] = [];
  for (const raw of out.split("\n")) {
    const clean = raw.slice(raw.lastIndexOf("\r") + 1).trim();
    const m = clean.match(MODEL_LINE);
    if (!m) continue;
    const value = m[1]!;
    const displayName = m[2]!.trim();
    if (seen.has(value)) continue;
    seen.add(value);
    const option: ModelOption = {
      value,
      displayName,
      efforts: BUILTIN_EFFORT_SUFFIX.test(value) ? [] : [...AGY_EFFORTS],
    };
    if (value.toLowerCase().startsWith("gemini")) gemini.push(option);
    else other.push(option);
  }
  return [...gemini, ...other];
}

/**
 * Traduce ajustes de Potion a flags de `agy`: modelo, esfuerzo (solo si el ID del modelo no fija ya uno)
 * y modo (`accept-edits`, `auto`, `plan`, o `--dangerously-skip-permissions` para `dontAsk`).
 */
export function agySettingsArgs(settings: SessionSettings): string[] {
  const args = settings.model && settings.model !== "default" ? ["--model", settings.model] : [];
  if (settings.effort && settings.effort !== "none" && settings.effort !== "minimal" && !BUILTIN_EFFORT_SUFFIX.test(settings.model)) {
    args.push("--effort", settings.effort);
  }
  switch (settings.permissionMode) {
    case "acceptEdits":
      args.push("--mode", "accept-edits");
      break;
    case "auto":
      args.push("--mode", "auto");
      break;
    case "plan":
      args.push("--mode", "plan");
      break;
    case "dontAsk":
      args.push("--dangerously-skip-permissions");
      break;
    case "default":
      break;
  }
  return args;
}
