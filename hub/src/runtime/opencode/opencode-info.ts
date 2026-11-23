import { EffortLevel, type ModelOption, type RuntimeUsage } from "../../protocol/index.ts";

// ponytail: la variante "thinking" (solo MiniMax) no tiene nivel de Potion y no se ofrece.
const EFFORTS: readonly EffortLevel[] = EffortLevel.options;
const MODEL_ID = /^[\w.-]+\/[\w.:-]+$/;

/**
 * `opencode models --verbose`: por cada modelo, una línea "proveedor/modelo" y su ficha en JSON.
 * De la ficha salen el nombre y los esfuerzos (las `variants` que coinciden con los niveles de Potion,
 * que `opencode run --variant` acepta). Sin ficha legible, el modelo queda con su id y sin esfuerzo.
 */
export function parseModels(out: string): ModelOption[] {
  const models: ModelOption[] = [];
  let id: string | null = null;
  let body: string[] = [];
  const flush = () => {
    if (!id) return;
    const info = parseJson(body.join("\n"));
    const variants = Object.keys(info?.variants ?? {});
    models.push({
      value: id,
      displayName: typeof info?.name === "string" ? info.name : id.slice(id.indexOf("/") + 1),
      efforts: EFFORTS.filter((e) => variants.includes(e)),
    });
  };
  for (const raw of out.split("\n")) {
    const line = raw.trim();
    if (MODEL_ID.test(line)) {
      flush();
      id = line;
      body = [];
    } else if (id) body.push(raw);
  }
  flush();
  return models;
}

/**
 * Lo usado con opencode en las últimas 5 h y 7 días, de su propia base de datos: cuenta todo el uso de
 * opencode, no solo el de Potion. opencode no publica los límites de su plan, así que no hay porcentaje.
 */
export function usageQuery(nowMs: number): string {
  const window = (label: string, sinceMs: number) =>
    `select '${label}', coalesce(sum(coalesce(json_extract(data,'$.tokens.input'),0) + coalesce(json_extract(data,'$.tokens.output'),0)),0), ` +
    `coalesce(sum(json_extract(data,'$.cost')),0) from message where json_extract(data,'$.role')='assistant' and time_created >= ${sinceMs}`;
  return `${window("5h", nowMs - 5 * 3600_000)} union all ${window("7d", nowMs - 7 * 86_400_000)}`;
}

/** Salida de `opencode db` (TSV con cabecera) de [usageQuery]. */
export function parseUsage(out: string): RuntimeUsage {
  const rows = new Map(
    out
      .split("\n")
      .map((l) => l.trim().split("\t"))
      .filter((c) => c.length === 3)
      .map(([label, tokens, cost]) => [label, { tokens: Number(tokens) || 0, costUsd: Number(cost) || 0 }] as const),
  );
  const empty = { tokens: 0, costUsd: 0 };
  return { fiveHour: rows.get("5h") ?? empty, sevenDay: rows.get("7d") ?? empty };
}

function parseJson(s: string): { name?: unknown; variants?: Record<string, unknown> } | null {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
