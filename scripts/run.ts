import { resolve } from "node:path";

// Ejecutar comandos desde los scripts de Potion (release, deploy): eco del comando, error con su salida.

/** Ejecuta `cmd` en `cwd` y devuelve su stdout; si falla, lanza un error con lo que dijo. */
export function run(cmd: string[], cwd = ".", env?: Record<string, string>): string {
  console.log(`$ ${cmd.join(" ")}`);
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "inherit", env: env ? { ...process.env, ...env } : undefined });
  const out = p.stdout.toString();
  if (p.exitCode !== 0) throw new Error(`"${cmd.join(" ")}" failed (exit ${p.exitCode}).\n${out}`);
  return out.trim();
}

/** Compila el hub en un solo binario con su commit grabado (`potion-hub --version`, decisión 0050). */
export function buildHub(repo: string, outfile: string, commit: string): void {
  run(["bun", "build", "--compile", "--minify", "--define", `POTION_BUILD_COMMIT=${JSON.stringify(commit)}`, "src/main.ts", "--outfile", resolve(outfile)], `${resolve(repo)}/hub`);
}
