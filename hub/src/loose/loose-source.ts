import type { LooseHistory, LooseHistoryMessage, LooseRuntime, LooseSession } from "../protocol/index.ts";

export type LooseListOptions = { limit?: number };
export type LooseHistoryOptions = { limit?: number; offset?: number; projectDir?: string };

/**
 * Fuente de sesiones sueltas de un runtime concreto (siempre en solo lectura).
 * Inyectable para tests sin llamar a los runtimes reales ni tocar `~/.claude` o `~/.gemini`.
 */
export interface LooseSource {
  readonly runtime: LooseRuntime;
  readonly canFork: boolean;
  list(opts?: LooseListOptions): Promise<LooseSession[]>;
  /** Devuelve null si la sesión no existe en este runtime. */
  get?(id: string): Promise<LooseSession | null>;
  /** Devuelve null si la sesión no existe en este runtime. */
  history(id: string, opts?: LooseHistoryOptions): Promise<LooseHistory | null>;
  /** Dónde mira al listar (carpetas o archivos), para explicar una lista vacía. */
  searched(): Promise<string[]>;
}

/** Convierte marcas de tiempo en ms, segundos, microsegundos o ISO 8601 a milisegundos epoch. */
export function toMillis(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value > 1e17) return Math.floor(value / 1_000_000);
    if (value > 1e14) return Math.floor(value / 1_000);
    if (value > 1e11) return Math.floor(value);
    if (value > 1e9) return Math.floor(value * 1_000);
    return Math.floor(value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (/^\d+(\.\d+)?$/.test(trimmed)) return toMillis(Number(trimmed));
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

/** Aplica offset y limit sobre una lista de mensajes simplificados. */
export function sliceMessages(messages: LooseHistoryMessage[], opts?: { limit?: number; offset?: number }): LooseHistoryMessage[] {
  const start = opts?.offset ?? 0;
  const end = opts?.limit !== undefined ? start + opts.limit : undefined;
  return start > 0 || end !== undefined ? messages.slice(start, end) : messages;
}
