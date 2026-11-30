/**
 * Fuzz sin dependencias: un PRNG con semilla (mulberry32) y un bucle que dice la semilla y el caso que
 * falló. Repetir uno: FUZZ_SEED=<semilla> bun test <archivo>. Más casos: FUZZ_RUNS=<n>.
 */
export type Rng = {
  next(): number;
  int(max: number): number;
  pick<T>(items: readonly T[]): T;
  bool(p?: number): boolean;
  subset<T>(items: readonly T[]): T[];
  text(max?: number): string;
};

export function rng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (max: number) => Math.floor(next() * max);
  const pick = <T>(items: readonly T[]) => items[int(items.length)]!;
  const CHARS = ['"', "{", "}", "[", "]", ":", ",", "\\", "\n", "\r", " ", "a", "Z", "0", "9", "ñ", "🧪", "\u0000", "PASS", "FAIL", "verdict", "evidenceIds"];
  return {
    next,
    int,
    pick,
    bool: (p = 0.5) => next() < p,
    subset: (items) => items.filter(() => next() < 0.5),
    text: (max = 40) => Array.from({ length: int(max) }, () => pick(CHARS)).join(""),
  };
}

export const FUZZ_RUNS = Number(process.env.FUZZ_RUNS ?? 2000);

/** Corre [runs] casos; si uno falla, el error lleva la semilla para repetirlo. */
export function fuzz(runs: number, body: (r: Rng, seed: number) => void | Promise<void>): Promise<void> {
  const base = process.env.FUZZ_SEED ? Number(process.env.FUZZ_SEED) : 0x5eed;
  const count = process.env.FUZZ_SEED ? 1 : runs;
  return (async () => {
    for (let i = 0; i < count; i++) {
      const seed = base + i;
      try {
        await body(rng(seed), seed);
      } catch (err) {
        throw new Error(`fuzz: falló con FUZZ_SEED=${seed}\n${(err as Error).message}`);
      }
    }
  })();
}
