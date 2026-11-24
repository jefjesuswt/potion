import { readFileSync } from "node:fs";

export type MemoryProbe = () => number | null;

/** MB disponibles según /proc/meminfo (Linux). Devuelve null si no se puede leer. */
export const procMemAvailableMb: MemoryProbe = () => {
  try {
    const m = readFileSync("/proc/meminfo", "utf8").match(/MemAvailable:\s+(\d+)/);
    return m ? Math.floor(Number(m[1]) / 1024) : null;
  } catch {
    return null;
  }
};

export type CapacityDecision = { ok: true } | { ok: false; kind: "limit" | "memory"; reason: string };

/**
 * Decide si se puede arrancar otra sesión de un runtime: cada runtime tiene su propio límite de
 * concurrencia (`claude`, `opencode`, `agy`…) y todos comparten el umbral mínimo de RAM libre.
 */
export class CapacityGuard {
  private readonly limits: Record<string, number>;
  private readonly defaultLimit: number;

  constructor(
    limits: number | Record<string, number>,
    private readonly minFreeMemoryMb: number,
    private readonly probe: MemoryProbe = procMemAvailableMb,
    defaultLimit?: number,
  ) {
    if (typeof limits === "number") {
      this.limits = { claude: limits };
      this.defaultLimit = defaultLimit ?? limits;
    } else {
      this.limits = { ...limits };
      this.defaultLimit = defaultLimit ?? limits.claude ?? 2;
    }
  }

  limitFor(runtime: string): number {
    return this.limits[runtime] ?? this.defaultLimit;
  }

  check(liveSessions: number, runtime = "claude"): CapacityDecision {
    const max = this.limitFor(runtime);
    if (liveSessions >= max) {
      return {
        ok: false,
        kind: "limit",
        reason: `${liveSessions} ${runtime} sessions are already active (max ${max}). Stop one or raise the limit in config.yaml.`,
      };
    }
    const free = this.probe();
    if (free !== null && free < this.minFreeMemoryMb) {
      return {
        ok: false,
        kind: "memory",
        reason: `Not enough free RAM: ${free} MB (needs ${this.minFreeMemoryMb} MB).`,
      };
    }
    return { ok: true };
  }
}
