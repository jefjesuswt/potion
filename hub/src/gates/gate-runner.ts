import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import type { GateStep } from "../protocol/index.ts";
import { spawnAndWait } from "../shared/run-command.ts";
import type { Gate, Harness } from "./harness.ts";

/** Lo que devuelve un comando: código de salida (null si se mató por tiempo) y su salida mezclada. */
export type SpawnResult = { exitCode: number | null; output: string };

/** Registro de un gate ejecutado, para construir el log de evidencia de la pasada. */
export type GateLogEntry = {
  name: string;
  command: string;
  exitCode: number | null;
  durationMs: number;
  output: string;
};

/** Lanza un comando y espera, sin bloquear el hub. Es un borde: los tests pasan uno falso. `env` se suma al del hub. */
export type Spawn = (cmd: string[], cwd: string, timeoutMs: number, env?: Record<string, string>) => Promise<SpawnResult>;

/** Final de la salida que se guarda y se devuelve al worker: lo útil de un error suele estar al final. */
export const OUTPUT_TAIL = 4_000;

export const bunSpawn: Spawn = async (cmd, cwd, timeoutMs, env) => {
  try {
    const r = await spawnAndWait(cmd, { cwd, timeoutMs, env });
    return { exitCode: r.code, output: r.out + r.err };
  } catch (err) {
    return { exitCode: 127, output: (err as Error).message }; // el ejecutable no existe
  }
};

/**
 * Una cadena va a una shell POSIX si la hay (en Windows, la de Git), para que el mismo harness sirva en
 * todas las máquinas ("./gradlew test" no existe en cmd); si no, a cmd. Una lista va tal cual.
 */
export function commandOf(gate: Gate, which: (bin: string) => string | null = Bun.which, platform = process.platform): string[] {
  if (Array.isArray(gate.run)) return gate.run;
  const sh = which("sh") ?? which("bash");
  if (sh) return [sh, "-c", gate.run];
  return platform === "win32" ? ["cmd", "/c", gate.run] : ["sh", "-c", gate.run];
}

/**
 * Si el gate corre donde hay un `package.json` sin su `node_modules` (worktree nuevo sin
 * enlazar), no lanza el comando: fallaría con un error críptico (p. ej. TS2688). Una línea clara.
 * No salta cuando el propio gate prepara sus deps (`bun install && …`), en workspaces con
 * `node_modules` elevado a un ancestro ni si el `package.json` no declara dependencias:
 * en esos casos el comando sí puede funcionar.
 */
export function missingDepsMessage(projectDir: string, cwd: string, run: string | string[]): string | null {
  const pkgFile = join(cwd, "package.json");
  if (!existsSync(pkgFile) || existsSync(join(cwd, "node_modules"))) return null;
  if (installsDeps(run) || hoistedNodeModules(projectDir, cwd) || !declaresDeps(pkgFile)) return null;
  const where = relative(projectDir, cwd) || ".";
  return `Missing dependencies in ${where}/node_modules: run 'bun install --frozen-lockfile' in ${where}.`;
}

/** El comando trae su propio `bun/npm/pnpm install` (o `yarn`): las deps ya van en camino. */
function installsDeps(run: string | string[]): boolean {
  const cmd = Array.isArray(run) ? run.join(" ") : run;
  return cmd
    .split(/&&|\|\||[|&;]/)
    .some((part) => /^\s*(bun|npm|pnpm)\s+(install|ci)\b/.test(part) || /^\s*yarn(\s+install)?(\s|$)/.test(part));
}

/** Un ancestro hasta `projectDir` trae `node_modules`: el paquete resuelve por hoisting. */
function hoistedNodeModules(projectDir: string, cwd: string): boolean {
  const top = resolve(projectDir);
  let dir = dirname(resolve(cwd));
  for (;;) {
    if (existsSync(join(dir, "node_modules"))) return true;
    if (dir === top || relative(top, dir).startsWith("..")) return false;
    const parent = dirname(dir);
    if (parent === dir) return false;
    dir = parent;
  }
}

/** Sin dependencias declaradas no hay nada que instalar: el comando ya funcionaba sin `node_modules`. */
function declaresDeps(pkgFile: string): boolean {
  try {
    const pkg = JSON.parse(readFileSync(pkgFile, "utf8")) as Record<string, unknown>;
    return ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"].some((k) => {
      const v = pkg[k];
      return !!v && typeof v === "object" && Object.keys(v).length > 0;
    });
  } catch {
    return true; // ilegible: que hable el comando, no el preflight
  }
}

/**
 * Ejecuta los gates en orden y para en el primero que falla (los siguientes quedan "pending").
 * `onStep` recibe la lista entera cada vez que cambia, para pintarla en vivo.
 */
export async function runGates(
  harness: Harness,
  projectDir: string,
  spawn: Spawn,
  onStep: (steps: GateStep[]) => void = () => {},
  now: () => number = Date.now,
  env?: Record<string, string>,
): Promise<{ passed: boolean; steps: GateStep[]; logs: GateLogEntry[] }> {
  const steps: GateStep[] = harness.gates.map((g) => ({ name: g.name, status: "pending" }));
  const logs: GateLogEntry[] = [];
  for (const [i, gate] of harness.gates.entries()) {
    steps[i] = { name: gate.name, status: "running" };
    onStep([...steps]);
    const started = now();
    const cwd = resolve(projectDir, gate.cwd ?? ".");
    const command = Array.isArray(gate.run) ? gate.run.join(" ") : gate.run;
    const missing = missingDepsMessage(projectDir, cwd, gate.run);
    if (missing) {
      const durationMs = now() - started;
      logs.push({ name: gate.name, command, exitCode: 127, durationMs, output: missing });
      steps[i] = { name: gate.name, status: "failed", durationMs, output: missing };
      onStep([...steps]);
      return { passed: false, steps, logs };
    }
    const r = await spawn(commandOf(gate), cwd, gate.timeoutSec * 1000, env);
    const durationMs = now() - started;
    logs.push({ name: gate.name, command, exitCode: r.exitCode, durationMs, output: r.output.slice(-OUTPUT_TAIL) });
    if (r.exitCode === 0) {
      steps[i] = { name: gate.name, status: "passed", durationMs };
      onStep([...steps]);
      continue;
    }
    const why = r.exitCode === null ? `Timed out after ${gate.timeoutSec}s.\n` : `Exit code ${r.exitCode}.\n`;
    steps[i] = { name: gate.name, status: "failed", durationMs, output: why + r.output.slice(-OUTPUT_TAIL) };
    onStep([...steps]);
    return { passed: false, steps, logs };
  }
  return { passed: true, steps, logs };
}
