export type CommandResult = { ok: boolean; out: string; err: string };

/** Ejecuta un comando y espera a que termine. Es un borde: los tests pasan uno falso. */
export type RunCommand = (cmd: string[], cwd?: string) => CommandResult;

/** Versión asíncrona para comandos que pueden tardar (p. ej. `podman start`) sin bloquear el event loop. */
export type AsyncRunCommand = (cmd: string[], cwd?: string) => Promise<CommandResult> | CommandResult;

export const runCommand: RunCommand = (cmd, cwd) => {
  try {
    const r = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
    return { ok: r.exitCode === 0, out: r.stdout.toString(), err: r.stderr.toString() };
  } catch (err) {
    // El ejecutable no existe (p. ej. `gh` sin instalar).
    return { ok: false, out: "", err: (err as Error).message };
  }
};

export const runCommandAsync: AsyncRunCommand = async (cmd, cwd) => {
  try {
    const proc = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
    const [out, err, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { ok: code === 0, out, err };
  } catch (err) {
    return { ok: false, out: "", err: (err as Error).message };
  }
};
