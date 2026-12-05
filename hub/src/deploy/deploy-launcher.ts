import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { BUILD } from "./build-info.ts";

/** Lo que escribe `scripts/deploy.ts` en `$POTION_HOME/deploy/status.json`. */
export type DeployRun = {
  state: "running" | "done" | "failed";
  step?: string;
  commit?: string;
  from?: string;
  startedAt: number;
  endedAt?: number;
  error?: string;
  nodes?: { name: string; result: string; error?: string }[];
};

export type DeployInfo = {
  commit: string;
  version: string;
  available: boolean;
  behind: number | null;
  latest: string | null;
  status: DeployRun | null;
};

type Exec = (cmd: string[], cwd: string) => Promise<{ ok: boolean; out: string }>;

export type DeployLauncherDeps = {
  /** `$POTION_HOME`: el clon vive en `deploy/repo`, el estado en `deploy/status.json`. */
  home: string;
  which?: (bin: string) => string | null;
  exec?: Exec;
  /** Arranca el comando fuera del hub (por defecto, sin esperar). */
  launch?: (cmd: string[]) => void;
  commit?: string;
};

const defaultExec: Exec = async (cmd, cwd) => {
  const p = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
  const [out, code] = await Promise.all([new Response(p.stdout).text(), p.exited]);
  return { ok: code === 0, out: out.trim() };
};

/**
 * El botón «Actualizar» (docs/features/actualizar.md): qué versión corre, si `origin/main` va por delante
 * y lanzar `scripts/deploy.ts` con `systemd-run --user`, fuera del proceso del hub para que el reinicio no lo mate.
 */
export class DeployLauncher {
  private lastCheck: { behind: number | null; latest: string | null } = { behind: null, latest: null };
  private readonly repo: string;
  private readonly exec: Exec;
  private readonly which: (bin: string) => string | null;
  private readonly commit: string;

  constructor(private readonly d: DeployLauncherDeps) {
    this.repo = join(d.home, "deploy", "repo");
    this.exec = d.exec ?? defaultExec;
    this.which = d.which ?? ((b) => Bun.which(b));
    this.commit = d.commit ?? BUILD.commit;
  }

  available(): boolean {
    return existsSync(join(this.repo, "scripts", "deploy.ts")) && Boolean(this.which("bun")) && Boolean(this.which("systemd-run"));
  }

  info(): DeployInfo {
    return { commit: this.commit, version: BUILD.version, available: this.available(), ...this.lastCheck, status: this.status() };
  }

  /** `git fetch` del clon y cuántos commits de `origin/main` no tiene el hub en marcha. */
  async check(): Promise<DeployInfo> {
    if (this.available()) {
      await this.exec(["git", "fetch", "-q", "origin", "main"], this.repo);
      const latest = await this.exec(["git", "rev-parse", "--short", "origin/main"], this.repo);
      const behind = this.commit === "dev" ? null : await this.exec(["git", "rev-list", "--count", `${this.commit}..origin/main`], this.repo);
      this.lastCheck = {
        latest: latest.ok ? latest.out : null,
        behind: behind?.ok ? Number(behind.out) : null,
      };
    }
    return this.info();
  }

  /** Lanza el despliegue. Falla si no se puede aquí o si ya hay uno en marcha. */
  start(desktop = false): void {
    const bun = this.which("bun");
    if (!this.available() || !bun) throw new Error("Updates run on the main hub's machine (needs ~/.potion/deploy/repo, bun and systemd-run).");
    if (this.running()) throw new Error("An update is already running.");
    const cmd = [
      "systemd-run", "--user", "--collect", `--unit=potion-deploy-${Date.now()}`, `--working-directory=${this.repo}`,
      `--setenv=PATH=${process.env.PATH ?? ""}`, `--setenv=POTION_HOME=${this.d.home}`,
      bun, "scripts/deploy.ts", ...(desktop ? ["--desktop"] : []),
    ];
    (this.d.launch ?? ((c) => void Bun.spawn(c, { stdout: "ignore", stderr: "ignore" })))(cmd);
  }

  private status(): DeployRun | null {
    const path = join(this.d.home, "deploy", "status.json");
    if (!existsSync(path)) return null;
    try {
      return JSON.parse(readFileSync(path, "utf8")) as DeployRun;
    } catch {
      return null;
    }
  }

  /** Un despliegue sigue vivo si su lock nombra un proceso que existe. */
  private running(): boolean {
    const lock = join(this.d.home, "deploy", "lock");
    if (!existsSync(lock)) return false;
    const pid = Number(readFileSync(lock, "utf8"));
    try {
      return pid > 0 && process.kill(pid, 0);
    } catch {
      return false;
    }
  }
}
