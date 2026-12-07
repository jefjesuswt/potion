import { homedir } from "node:os";
import { join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { DomainError } from "../shared/domain-error.ts";
import { formatIssues } from "../shared/format-issues.ts";

const PushConfig = z
  .object({
    /** Servidor ntfy (modo antiguo de 0005): sin esto solo hay WebSocket (opción a de la 0052). */
    ntfyUrl: z.string().url().optional(),
    /** Tema secreto: quien lo conozca puede leer tus notificaciones en un servidor público. */
    topic: z
      .string()
      .regex(/^[A-Za-z0-9_-]{16,64}$/, "topic of 16 to 64 characters [A-Za-z0-9_-]; make it hard to guess")
      .optional(),
    accessToken: z.string().optional(),
    /** URL del hub que el teléfono puede alcanzar (p. ej. http://100.x.y.z:7317 por Tailscale). */
    hubUrl: z.string().url().optional(),
    detail: z.enum(["minimal", "full"]).default("minimal"),
  })
  .refine((p) => !p.ntfyUrl || p.topic, { message: "push.topic es obligatorio si hay push.ntfyUrl" })
  .refine((p) => !p.topic || p.ntfyUrl, { message: "push.ntfyUrl es obligatorio si hay push.topic" });
export type PushConfig = z.infer<typeof PushConfig>;

export const DEFAULT_SEARXNG_URL = "http://127.0.0.1:8888";

const SearchConfigFile = z.object({
  searxngUrl: z.string().url().optional(),
  autostart: z.boolean().default(true),
});
export type SearchConfig = { searxngUrl: string; autostart: boolean };

/** Archivo de tarjetas: días en done antes del barrido automático (por defecto 7). */
const BoardConfigFile = z.object({
  archiveAfterDays: z.number().min(1).default(7),
});
export type BoardConfig = z.infer<typeof BoardConfigFile>;

/** Límites de concurrencia por defecto para cada runtime si no se especifican en config.yaml. */
export const DEFAULT_RUNTIME_LIMITS: Readonly<Record<string, number>> = {
  claude: 2,
  opencode: 4,
  agy: 2,
};

const ConfigFile = z.object({
  host: z.string().default("127.0.0.1"),
  port: z.number().int().default(7317),
  /** Tope de sesiones concurrentes de Claude (y valor de reserva para runtimes sin límite propio). */
  maxConcurrentSessions: z.number().int().min(1).max(8).default(2),
  /** Límites de concurrencia por runtime: p. ej. `{ claude: 2, opencode: 4, agy: 2 }`. */
  runtimeLimits: z.record(z.string(), z.number().int().min(1).max(8)).default({}),
  minFreeMemoryMb: z.number().int().default(2048),
  claudeExecutable: z.string().optional(),
  /** opencode (para personas con runtime: opencode). Por defecto, el del PATH si existe. */
  opencodeExecutable: z.string().optional(),
  /** agy (Antigravity CLI, para personas con runtime: agy / Gemini). Por defecto, el del PATH si existe. */
  agyExecutable: z.string().optional(),
  push: PushConfig.optional(),
  search: SearchConfigFile.default({ autostart: true }),
  board: BoardConfigFile.default({ archiveAfterDays: 7 }),
});

/** Combina `maxConcurrentSessions`, los valores por defecto por runtime y los overrides de `runtimeLimits`. */
export function resolveRuntimeLimits(maxConcurrentSessions: number, overrides: Record<string, number> = {}): Record<string, number> {
  return {
    ...DEFAULT_RUNTIME_LIMITS,
    claude: maxConcurrentSessions,
    ...overrides,
  };
}

export type HubConfig = Omit<z.infer<typeof ConfigFile>, "search" | "board"> & {
  search: SearchConfig;
  board: BoardConfig;
  home: string;
  personasDir: string;
  dbPath: string;
  tokenPath: string;
  pushSecretPath: string;
};

export class ConfigError extends DomainError {
  constructor(message: string) {
    super("invalid_config", message);
  }
}

/** Carga la configuración de `$POTION_HOME/config.yaml` (por defecto ~/.potion). Todo es opcional. */
export function loadConfig(env: Record<string, string | undefined> = process.env): HubConfig {
  const home = env.POTION_HOME ?? join(homedir(), ".potion");
  const file = join(home, "config.yaml");
  const parsed = parseConfigFile(file);
  const envSearxngUrl = env.POTION_SEARXNG_URL?.trim();
  if (envSearxngUrl) {
    const checked = z.string().url().safeParse(envSearxngUrl);
    if (!checked.success) throw new ConfigError(`Invalid POTION_SEARXNG_URL: ${formatIssues(checked.error)}`);
  }
  return {
    ...parsed,
    search: {
      searxngUrl: envSearxngUrl || parsed.search.searxngUrl || DEFAULT_SEARXNG_URL,
      autostart: parsed.search.autostart,
    },
    home,
    personasDir: join(home, "personas"),
    dbPath: join(home, "hub.sqlite"),
    tokenPath: join(home, "token"),
    pushSecretPath: join(home, "push-secret"),
  };
}

function parseConfigFile(file: string) {
  if (!existsSync(file)) return ConfigFile.parse({});
  let raw: unknown;
  try {
    raw = Bun.YAML.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new ConfigError(`${file} is not valid YAML: ${(err as Error).message}`);
  }
  const result = ConfigFile.safeParse(raw ?? {});
  if (!result.success) throw new ConfigError(`${file} is invalid: ${formatIssues(result.error)}`);
  return result.data;
}
