/**
 * Versión mayor de la CLI de opencode instalada. La 2.x cambió `opencode run`: ya no tiene `--dir` (usa la carpeta
 * del proceso), ni `--variant` (el esfuerzo va en el modelo: `provider/model#variant`), ni `--command` (los
 * `/comandos` van como texto). La 1.x los necesita. En el PC del usuario hay 1.19 y en la laptop 2.3 (2026-11-30).
 */
export function opencodeMajor(executable: string): number {
  try {
    const out = Bun.spawnSync([executable, "--version"], { stdout: "pipe", stderr: "ignore" }).stdout.toString();
    return parseOpencodeMajor(out);
  } catch {
    return 1;
  }
}

/** "opencode v2.3.0" / "1.19.0" → 2 / 1. Sin versión legible, 1 (el comportamiento de siempre). */
export function parseOpencodeMajor(out: string): number {
  const m = /v?(\d+)\.\d+/.exec(out);
  return m ? Number(m[1]) : 1;
}
