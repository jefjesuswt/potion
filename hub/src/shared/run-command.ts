import { readLines } from "./read-lines.ts";

export type CommandResult = { ok: boolean; out: string; err: string };

/** Ejecuta un comando y espera a que termine. Es un borde: los tests pasan uno falso. */
export type RunCommand = (cmd: string[], cwd?: string) => CommandResult;

/** Versión asíncrona para comandos que pueden tardar (p. ej. `podman start`) sin bloquear el event loop. */
export type AsyncRunCommand = (cmd: string[], cwd?: string) => Promise<CommandResult> | CommandResult;

/** `env` se suma al del hub. `stdin`: texto que recibe el proceso (sin él, nada). `timeoutMs`: lo mata pasado ese tiempo. */
export type SpawnOptions = { cwd?: string; env?: Record<string, string>; stdin?: string; timeoutMs?: number };

/** Código de salida (null si se mató por tiempo), stdout y stderr. */
export type SpawnResult = { code: number | null; out: string; err: string };

export const runCommand: RunCommand = (cmd, cwd) => {
  try {
    const r = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
    return { ok: r.exitCode === 0, out: r.stdout.toString(), err: r.stderr.toString() };
  } catch (err) {
    // El ejecutable no existe (p. ej. `gh` sin instalar).
    return { ok: false, out: "", err: (err as Error).message };
  }
};

/** Lanza un comando y espera a que termine. Lanza una excepción si el ejecutable no existe. */
export async function spawnAndWait(cmd: string[], opts: SpawnOptions = {}): Promise<SpawnResult> {
  const proc = Bun.spawn(cmd, { ...spawnBase(opts), stdout: "pipe", stderr: "pipe" });
  let timedOut = false;
  const timer = opts.timeoutMs === undefined ? undefined : setTimeout(() => ((timedOut = true), proc.kill()), opts.timeoutMs);
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  clearTimeout(timer);
  return { code: timedOut ? null : code, out, err };
}

export const runCommandAsync: AsyncRunCommand = async (cmd, cwd) => {
  try {
    const r = await spawnAndWait(cmd, { cwd });
    return { ok: r.code === 0, out: r.out, err: r.err };
  } catch (err) {
    return { ok: false, out: "", err: (err as Error).message };
  }
};

/** Un proceso cuya salida se lee línea a línea mientras corre (NDJSON de opencode o agy). */
export type LineProcess = { lines: AsyncIterable<string>; exited: Promise<number>; stderr: Promise<string>; kill(): void };

/** Lanza un comando y da su stdout por líneas, su fin, su stderr y cómo matarlo. */
export function spawnLines(cmd: string[], opts: SpawnOptions = {}): LineProcess {
  const proc = Bun.spawn(cmd, { ...spawnBase(opts), stdout: "pipe", stderr: "pipe" });
  return {
    lines: readLines(proc.stdout),
    exited: proc.exited,
    stderr: new Response(proc.stderr).text(),
    kill: () => proc.kill(),
  };
}

function spawnBase(opts: SpawnOptions) {
  return {
    cwd: opts.cwd,
    env: opts.env ? { ...process.env, ...opts.env } : undefined,
    stdin: opts.stdin === undefined ? ("ignore" as const) : new Blob([opts.stdin]),
  };
}
