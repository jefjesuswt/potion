export type CommandResult = { ok: boolean; out: string; err: string };

/** Ejecuta un comando y espera a que termine. Es un borde: los tests pasan uno falso. */
export type RunCommand = (cmd: string[], cwd?: string) => CommandResult;

export const runCommand: RunCommand = (cmd, cwd) => {
  try {
    const r = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
    return { ok: r.exitCode === 0, out: r.stdout.toString(), err: r.stderr.toString() };
  } catch (err) {
    // El ejecutable no existe (p. ej. `gh` sin instalar).
    return { ok: false, out: "", err: (err as Error).message };
  }
};
