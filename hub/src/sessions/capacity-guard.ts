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

export type CapacityDecision = { ok: true } | { ok: false; reason: string };

/** Decide si se puede arrancar otra sesión: límite de concurrencia y RAM libre mínima. */
export class CapacityGuard {
  constructor(
    private readonly maxConcurrent: number,
    private readonly minFreeMemoryMb: number,
    private readonly probe: MemoryProbe = procMemAvailableMb,
  ) {}

  check(liveSessions: number): CapacityDecision {
    if (liveSessions >= this.maxConcurrent) {
      return { ok: false, reason: `${liveSessions} sessions are already active (max ${this.maxConcurrent}). Stop one or raise the limit in config.yaml.` };
    }
    const free = this.probe();
    if (free !== null && free < this.minFreeMemoryMb) {
      return { ok: false, reason: `Not enough free RAM: ${free} MB (needs ${this.minFreeMemoryMb} MB).` };
    }
    return { ok: true };
  }
}
