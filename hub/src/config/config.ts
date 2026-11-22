import { homedir } from "node:os";
import { join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";

const ConfigFile = z.object({
  host: z.string().default("127.0.0.1"),
  port: z.number().int().default(7317),
  maxConcurrentSessions: z.number().int().min(1).max(8).default(2),
  minFreeMemoryMb: z.number().int().default(2048),
  claudeExecutable: z.string().optional(),
});

export type HubConfig = z.infer<typeof ConfigFile> & {
  home: string;
  personasDir: string;
  dbPath: string;
  tokenPath: string;
};

/** Carga la configuración de `$POTION_HOME/config.yaml` (por defecto ~/.potion). Todo es opcional. */
export function loadConfig(env: Record<string, string | undefined> = process.env): HubConfig {
  const home = env.POTION_HOME ?? join(homedir(), ".potion");
  const file = join(home, "config.yaml");
  const raw = existsSync(file) ? Bun.YAML.parse(readFileSync(file, "utf8")) : {};
  const parsed = ConfigFile.parse(raw ?? {});
  return {
    ...parsed,
    home,
    personasDir: join(home, "personas"),
    dbPath: join(home, "hub.sqlite"),
    tokenPath: join(home, "token"),
  };
}
