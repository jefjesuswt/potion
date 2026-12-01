import type { LooseHistory, LooseHistoryMessage, LooseMessageRole, LooseSession } from "../protocol/index.ts";
import { sliceMessages, toMillis, type LooseHistoryOptions, type LooseListOptions, type LooseSource } from "./loose-source.ts";

/** Ejecuta una orden de solo lectura de opencode en una carpeta concreta; null si falla. Inyectable para tests. */
export type RunOpencodeCli = (args: string[], cwd?: string) => Promise<string | null>;

export type OpencodeLooseSourceOptions = {
  executable?: string;
  /** Carpetas recientes de la máquina (sesiones del hub + navegador de carpetas). */
  /** Carpetas donde buscar (opencode solo lista por carpeta). Puede ser asíncrono: sale de las otras fuentes. */
  recentDirs: () => string[] | Promise<string[]>;
  cli?: RunOpencodeCli;
};

/**
 * Descubre sesiones de opencode ejecutando `opencode session list --format json` en cada carpeta
 * reciente sin repetir, y lee su historial con `opencode session export <id>`. Solo lectura.
 */
const LIST_CONCURRENCY = 8;

export class OpencodeLooseSource implements LooseSource {
  readonly runtime = "opencode" as const;
  readonly canFork = true;
  private readonly cli: RunOpencodeCli;

  constructor(private readonly opts: OpencodeLooseSourceOptions) {
    this.cli = opts.cli ?? bunRunOpencode(opts.executable ?? "opencode");
  }

  async searched(): Promise<string[]> {
    return uniqueDirs(await this.opts.recentDirs());
  }

  async list(opts?: LooseListOptions): Promise<LooseSession[]> {
    const dirs = uniqueDirs(await this.opts.recentDirs());
    const byId = new Map<string, LooseSession>();
    // Una llamada a la CLI por carpeta: de 8 en 8 para que listar decenas de carpetas no tarde decenas de segundos.
    for (let i = 0; i < dirs.length; i += LIST_CONCURRENCY) {
      const batch = dirs.slice(i, i + LIST_CONCURRENCY);
      const outs = await Promise.all(batch.map((dir) => this.cli(["session", "list", "--format", "json"], dir).catch(() => null)));
      outs.forEach((out, j) => {
        if (!out) return;
        for (const s of parseOpencodeList(out, batch[j])) {
          const prev = byId.get(s.id);
          if (!prev || s.updatedAt > prev.updatedAt) byId.set(s.id, s);
        }
      });
    }
    const sorted = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    return opts?.limit !== undefined ? sorted.slice(0, opts.limit) : sorted;
  }

  async get(id: string): Promise<LooseSession | null> {
    const listed = (await this.list()).find((s) => s.id === id);
    if (listed) return listed;
    const out = await this.cli(["session", "export", id]).catch(() => null);
    return out ? parseOpencodeExportMeta(out, id) : null;
  }

  async history(id: string, opts?: LooseHistoryOptions): Promise<LooseHistory | null> {
    const out = await this.cli(["session", "export", id]).catch(() => null);
    if (!out) return null;
    const messages = parseOpencodeExportMessages(out);
    if (!messages) return null;
    return { messages: sliceMessages(messages, opts) };
  }
}

type OpencodeSessionEntry = {
  id?: string;
  title?: string;
  directory?: string;
  cwd?: string;
  updated?: unknown;
  updatedAt?: unknown;
  created?: unknown;
  createdAt?: unknown;
  time?: { updated?: unknown; created?: unknown };
};

export function parseOpencodeList(raw: string, fallbackDir: string): LooseSession[] {
  const parsed = parseJsonPayload(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((item): LooseSession[] => {
    const e = item as OpencodeSessionEntry;
    if (!e || typeof e.id !== "string" || !e.id.trim()) return [];
    const updatedAt = toMillis(e.updated ?? e.updatedAt ?? e.time?.updated) ?? 0;
    const createdAt = toMillis(e.created ?? e.createdAt ?? e.time?.created);
    return [
      {
        runtime: "opencode",
        id: e.id,
        title: e.title?.trim() || e.id,
        projectDir: (typeof e.directory === "string" && e.directory) || (typeof e.cwd === "string" && e.cwd) || fallbackDir,
        updatedAt,
        ...(createdAt !== undefined ? { createdAt } : {}),
        canFork: true,
      },
    ];
  });
}

function parseOpencodeExportMeta(raw: string, id: string): LooseSession | null {
  const parsed = parseJsonPayload(raw) as { info?: OpencodeSessionEntry } | null;
  const info = parsed?.info;
  if (!info || typeof info !== "object") return null;
  const updatedAt = toMillis(info.updated ?? info.updatedAt ?? info.time?.updated) ?? 0;
  const createdAt = toMillis(info.created ?? info.createdAt ?? info.time?.created);
  return {
    runtime: "opencode",
    id: info.id ?? id,
    title: info.title?.trim() || id,
    projectDir: info.directory ?? info.cwd ?? "",
    updatedAt,
    ...(createdAt !== undefined ? { createdAt } : {}),
    canFork: true,
  };
}

export function parseOpencodeExportMessages(raw: string): LooseHistoryMessage[] | null {
  const parsed = parseJsonPayload(raw) as { messages?: unknown } | null;
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.messages)) return null;
  return parsed.messages.flatMap(toExportMessage);
}

function toExportMessage(entry: unknown): LooseHistoryMessage[] {
  if (!entry || typeof entry !== "object") return [];
  const e = entry as {
    info?: { role?: unknown; time?: { created?: unknown } };
    role?: unknown;
    parts?: unknown;
    content?: unknown;
    time?: { created?: unknown };
    createdAt?: unknown;
    at?: unknown;
  };
  const rawRole = e.info?.role ?? e.role;
  const role: LooseMessageRole | null =
    rawRole === "user" || rawRole === "assistant" || rawRole === "system" ? rawRole : null;
  if (!role) return [];
  const text = extractOpencodeText(e.parts ?? e.content);
  if (!text) return [];
  const at = toMillis(e.info?.time?.created ?? e.time?.created ?? e.createdAt ?? e.at);
  return [{ role, text, ...(at !== undefined ? { at } : {}) }];
}

function extractOpencodeText(parts: unknown): string {
  if (typeof parts === "string") return parts.trim();
  if (!Array.isArray(parts)) return "";
  return parts
    .flatMap((p) => {
      if (typeof p === "string") return [p];
      if (p && typeof p === "object" && (p as { type?: unknown }).type === "text") {
        const text = (p as { text?: unknown }).text;
        return typeof text === "string" ? [text] : [];
      }
      return [];
    })
    .join("\n")
    .trim();
}

/** `opencode session export` puede imprimir una línea de cabecera antes del JSON. */
function parseJsonPayload(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.search(/[\[{]/);
    if (start <= 0) return null;
    try {
      return JSON.parse(trimmed.slice(start));
    } catch {
      return null;
    }
  }
}

function uniqueDirs(dirs: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const d of dirs) {
    const clean = d.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function bunRunOpencode(executable: string): RunOpencodeCli {
  return async (args, cwd) => {
    const proc = Bun.spawn([executable, ...args], { cwd, stdout: "pipe", stderr: "ignore" });
    const [stdout, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
    return code === 0 ? stdout : null;
  };
}
