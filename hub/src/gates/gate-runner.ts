import { resolve } from "node:path";
import type { GateStep } from "../protocol/index.ts";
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
    const p = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe", env: env ? { ...process.env, ...env } : undefined });
    let timedOut = false;
    const timer = setTimeout(() => ((timedOut = true), p.kill()), timeoutMs);
    const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
    clearTimeout(timer);
    return { exitCode: timedOut ? null : code, output: out + err };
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
    const r = await spawn(commandOf(gate), resolve(projectDir, gate.cwd ?? "."), gate.timeoutSec * 1000, env);
    const durationMs = now() - started;
    const command = Array.isArray(gate.run) ? gate.run.join(" ") : gate.run;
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
