import { existsSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";

/**
 * Blast radius (docs/features/blast-radius.md, idea de anthropics/claude-code-playground, Apache-2.0):
 * antes de un comando que borra o descarta trabajo, qué se perdería. Clasifica el comando sin ejecutarlo
 * y mide con git/find/du pasando las rutas como argumentos, nunca por una shell.
 */
export type Destructive =
  | { kind: "rm"; dir: string; paths: string[] }
  | { kind: "discard"; dir: string; paths: string[] }
  | { kind: "clean"; dir: string; flags: string[] }
  | { kind: "force-push"; dir: string };

const MEASURE_TIMEOUT_MS = 3000;
const LIST = 5;

/** Palabras de un comando de shell, con comillas simples y dobles (sin expansiones). */
function words(segment: string): string[] {
  return [...segment.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
}

/** Lo destructivo de `command` ejecutado en `cwd`; sigue los `cd` y `git -C`. Vacío si no hay nada. */
export function destructiveParts(command: string, cwd: string): Destructive[] {
  const out: Destructive[] = [];
  let dir = cwd;
  const at = (p: string, base: string) => (isAbsolute(p) ? p : join(base, p));
  for (const segment of command.split(/&&|\|\||;|\n/)) {
    let w = words(segment.trim());
    if (w[0] === "sudo") w = w.slice(1);
    if (w[0] === "cd" && w[1]) dir = at(w[1], dir);
    else if (w[0] === "rm") {
      const flags = w.slice(1).filter((a) => a.startsWith("-"));
      const recursiveOrForce = flags.some((f) => /^-[a-zA-Z]*[rRf]/.test(f) || f === "--recursive" || f === "--force");
      const paths = w.slice(1).filter((a) => !a.startsWith("-"));
      if (recursiveOrForce && paths.length) out.push({ kind: "rm", dir, paths: paths.map((p) => at(p, dir)) });
    } else if (w[0] === "git") {
      let i = 1;
      let gdir = dir;
      while (w[i] === "-C" && w[i + 1]) (gdir = at(w[i + 1], gdir)), (i += 2);
      const [sub, ...args] = w.slice(i);
      if (sub === "reset" && args.includes("--hard")) out.push({ kind: "discard", dir: gdir, paths: [] });
      else if ((sub === "checkout" && (args.includes(".") || args.includes("--"))) || (sub === "restore" && !args.includes("--staged"))) {
        const paths = args.filter((a) => a !== "--" && !a.startsWith("-") && a !== ".");
        out.push({ kind: "discard", dir: gdir, paths });
      } else if (sub === "clean" && args.some((a) => /^-[a-zA-Z]*f/.test(a) || a === "--force")) {
        out.push({ kind: "clean", dir: gdir, flags: args.filter((a) => a.startsWith("-")) });
      } else if (sub === "push" && args.some((a) => a === "-f" || a.startsWith("--force") || /^\+/.test(a))) {
        out.push({ kind: "force-push", dir: gdir });
      }
    }
  }
  return out;
}

function run(cmd: string[], cwd: string): string {
  if (!existsSync(cwd)) return "";
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "ignore", timeout: MEASURE_TIMEOUT_MS });
  return p.exitCode === 0 ? p.stdout.toString().trimEnd() : ""; // sin trim() inicial: « M a.ts» lleva espacio delante
}

const lines = (s: string) => s.split("\n").filter(Boolean);
const some = (names: string[]) => names.slice(0, LIST).join(", ") + (names.length > LIST ? `, +${names.length - LIST} more` : "");
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Una línea por parte destructiva: qué se perdería. */
export function measure(d: Destructive): string | null {
  switch (d.kind) {
    case "rm": {
      const existing = d.paths.filter((p) => existsSync(p));
      if (!existing.length) return null;
      const files = lines(run(["find", ...existing, "-type", "f"], d.dir)).length;
      const kb = lines(run(["du", "-sk", ...existing], d.dir)).reduce((sum, l) => sum + (Number(l.split(/\s+/)[0]) || 0), 0);
      const size = kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
      return `rm deletes ${plural(files, "file")} (${size}): ${some(existing.map((p) => relative(d.dir, p) || "."))}`;
    }
    case "discard": {
      const changed = lines(run(["git", "status", "--porcelain", "--", ...d.paths], d.dir)).filter((l) => !l.startsWith("??"));
      if (!changed.length) return null;
      return `Uncommitted changes in ${plural(changed.length, "file")} are lost: ${some(changed.map((l) => l.slice(3)))}`;
    }
    case "clean": {
      const dryFlags = d.flags.map((f) => f.replace(/f/g, "")).filter((f) => f !== "-" && f !== "--force");
      const gone = lines(run(["git", "clean", "-n", ...dryFlags], d.dir)).map((l) => l.replace(/^Would remove /, ""));
      return gone.length ? `git clean deletes ${plural(gone.length, "untracked path")}: ${some(gone)}` : null;
    }
    case "force-push": {
      const dropped = Number(run(["git", "rev-list", "--count", "HEAD..@{u}"], d.dir)) || 0;
      return dropped ? `Force push drops ${plural(dropped, "commit")} from the remote branch` : null;
    }
  }
}

/** El informe para la tarjeta de permiso, o undefined si el comando no pierde nada medible. */
export function blastRadius(command: string, cwd: string): string | undefined {
  const report = destructiveParts(command, cwd).map(measure).filter(Boolean);
  return report.length ? report.join("\n") : undefined;
}
