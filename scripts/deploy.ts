// Autodespliegue de Potion (docs/decisions/0050-autodespliegue.md). Corre en la máquina del hub principal,
// sobre el clon del repo en el que vive (normalmente ~/.potion/deploy/repo, nunca el de trabajo de los agentes):
//   bun scripts/deploy.ts              → main al día, gates, compila, instala, reinicia el hub al quedar libre y actualiza los nodos
//   bun scripts/deploy.ts --desktop    → además compila e instala la app de escritorio Tauri (potion-tauri + .desktop/icono)
//   bun scripts/deploy.ts --rollback   → vuelve a los binarios .prev y reinicia
// Otras opciones: --skip-gates, --no-restart, --no-nodes, --ref <rama>, --bin <carpeta>.
// El avance queda en $POTION_HOME/deploy/status.json (lo lee la app) y en la salida estándar.
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { buildHub, run } from "./run.ts";

export type DeployOptions = {
  ref: string;
  bin: string;
  gates: boolean;
  desktop: boolean;
  restart: boolean;
  nodes: boolean;
  rollback: boolean;
};

export type Runner = (cmd: string[], cwd?: string) => string;

/** Dependencias inyectables para probar deploy() sin git, cargo ni hub reales. */
export type DeployDeps = {
  run?: Runner;
  buildHub?: (repo: string, outfile: string, commit: string) => void;
};

export type DeployStep = "update" | "deps" | "gates" | "build" | "desktop" | "install" | "restart" | "nodes" | "rollback";

export type DeployStatus = {
  state: "running" | "done" | "failed";
  step?: DeployStep;
  /** Commit que se está desplegando (o el que quedó, al acabar). */
  commit?: string;
  /** Commit del hub antes de empezar. */
  from?: string;
  startedAt: number;
  endedAt?: number;
  error?: string;
  nodes?: { name: string; result: string; error?: string }[];
};

export function parseArgs(argv: string[], home = homedir()): DeployOptions {
  const value = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return {
    ref: value("--ref") ?? "main",
    bin: value("--bin") ?? join(home, ".local", "bin"),
    gates: !argv.includes("--skip-gates"),
    desktop: argv.includes("--desktop"),
    restart: !argv.includes("--no-restart"),
    nodes: !argv.includes("--no-nodes"),
    rollback: argv.includes("--rollback"),
  };
}

/** Puerto del hub en `config.yaml` (por defecto 7317). */
export function hubPort(configYaml: string): number {
  const m = /^port:\s*(\d+)\s*$/m.exec(configYaml);
  return m ? Number(m[1]) : 7317;
}

const potionHome = () => process.env.POTION_HOME ?? join(homedir(), ".potion");
const statusPath = () => join(potionHome(), "deploy", "status.json");

function writeStatus(s: DeployStatus): void {
  mkdirSync(dirname(statusPath()), { recursive: true });
  writeFileSync(statusPath(), `${JSON.stringify(s, null, 2)}\n`);
}

/** Un solo despliegue a la vez: el lock guarda el pid del que corre. */
function takeLock(): () => void {
  const lock = join(potionHome(), "deploy", "lock");
  mkdirSync(dirname(lock), { recursive: true });
  if (existsSync(lock)) {
    const pid = Number(readFileSync(lock, "utf8"));
    if (pid && isAlive(pid)) throw new Error(`Another deploy is running (pid ${pid}).`);
  }
  writeFileSync(lock, String(process.pid));
  return () => rmSync(lock, { force: true });
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Instala `next` en `target`, dejando el anterior en `target.prev`. */
function swap(next: string, target: string): void {
  if (existsSync(target)) copyFileSync(target, `${target}.prev`);
  renameSync(next, target);
}

/** La web única viaja con el hub (docs/web-migration.md §1.2): si el repo la trae, se compila y se instala junto al binario. */
export function hasWeb(repo: string): boolean {
  return existsSync(join(repo, "web", "package.json"));
}

/** Dónde queda el `dist` instalado (lo lee el hub tras `POTION_WEB_DIR` y el `web/dist` del repo). */
export function webDistTarget(bin: string): string {
  return join(bin, "potion-web-dist");
}
/** Copia `repo/web/dist` junto al binario, guardando el anterior en `.prev` (como los binarios). */
export function installWebDist(repo: string, bin: string): boolean {
  const from = join(repo, "web", "dist");
  if (!existsSync(from)) return false;
  mkdirSync(bin, { recursive: true });
  const target = webDistTarget(bin);
  if (existsSync(target)) {
    rmSync(`${target}.prev`, { recursive: true, force: true });
    renameSync(target, `${target}.prev`);
  }
  cpSync(from, target, { recursive: true });
  return true;
}
/** Compila la app de escritorio Tauri en release (GPUI está congelado por 0054) y devuelve el binario. */
export function buildDesktop(
  repo: string,
  runner: Runner = run,
  targetDir = process.env.CARGO_TARGET_DIR,
): string {
  // `tauri/custom-protocol` es lo que pone `tauri build`: sin él Tauri compila con cfg(dev).
  runner(["cargo", "build", "--release", "--features", "tauri/custom-protocol"], join(repo, "tauri", "src-tauri"));
  return join(targetDir ?? join(repo, "tauri", "src-tauri", "target"), "release", "potion-tauri");
}

/** Aparta el lanzador del empaquetado viejo de GPUI (`potion.desktop` → `.prev`) si apunta a `potion-gpui`. */
export function removeLegacyDesktopEntry(
  dataHome = process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"),
): boolean {
  const legacy = join(dataHome, "applications", "potion.desktop");
  try {
    if (!readFileSync(legacy, "utf8").includes("potion-gpui")) return false;
    rmSync(`${legacy}.prev`, { force: true });
    renameSync(legacy, `${legacy}.prev`);
    return true;
  } catch {
    return false;
  }
}

/** Rollback: devuelve el lanzador viejo de GPUI que `installDesktop` apartó. */
export function restoreLegacyDesktopEntry(
  dataHome = process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"),
): boolean {
  const legacy = join(dataHome, "applications", "potion.desktop");
  try {
    if (!existsSync(`${legacy}.prev`)) return false;
    renameSync(`${legacy}.prev`, legacy);
    return true;
  } catch {
    return false;
  }
}

/** Instala `potion-tauri` en `bin` (con `.prev`) y le pide que escriba su `.desktop` e icono. */
export function installDesktop(
  binary: string,
  bin: string,
  runner: Runner = run,
  dataHome = process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"),
): string {
  mkdirSync(bin, { recursive: true });
  const target = join(bin, "potion-tauri");
  copyFileSync(binary, `${target}.new`);
  chmodSync(`${target}.new`, 0o755);
  swap(`${target}.new`, target);
  runner([target, "--install-desktop"]);
  removeLegacyDesktopEntry(dataHome);
  return target;
}

/** Habla con el hub local como el usuario (su token), con el cliente del propio hub. */
async function hubCall<T>(type: string, payload: unknown): Promise<T> {
  const { HubClient } = await import("../hub/src/client/hub-client.ts");
  const home = potionHome();
  const port = hubPort(existsSync(join(home, "config.yaml")) ? readFileSync(join(home, "config.yaml"), "utf8") : "");
  const hub = await HubClient.connect(`ws://127.0.0.1:${port}/ws`);
  try {
    const welcome = hub.waitFor("welcome");
    await hub.request("hello", { token: readFileSync(join(home, "token"), "utf8").trim() });
    if (type === "hello") return (await welcome) as T;
    return (await hub.request(type as never, payload as never)) as T;
  } finally {
    hub.close();
  }
}

/** Si el hub responde y qué commit dice (un hub anterior a 0050 responde sin commit). */
type Probe = { up: boolean; commit?: string };
const probe = async (): Promise<Probe> =>
  hubCall<{ potionCommit?: string }>("hello", {}).then((w) => ({ up: true, commit: w?.potionCommit }), () => ({ up: false }));
const runningCommit = async (): Promise<string | undefined> => (await probe()).commit;

/** Cuándo dar por vuelto el hub. Despliegue: con el commit nuevo. Rollback: responde tras haberse caído. */
export function backCheck(rollback: boolean, commit: string | undefined): (p: Probe) => boolean {
  let wentDown = false;
  return (p) => {
    if (!p.up) wentDown = true;
    return rollback ? wentDown && p.up : p.up && p.commit === commit;
  };
}

type NodeRow = { id: string; online: boolean };

/** Ids de los nodos en línea ahora (vacío si el hub no responde o no es el principal). */
const onlineNodes = async (): Promise<string[]> =>
  ((await hubCall<NodeRow[]>("nodes.list", {}).catch(() => [])) ?? []).filter((n) => n.online).map((n) => n.id);

/** Tras reiniciar el principal, los nodos tardan en reconectar (1, 2, 4, 8, 16 s): espera a que vuelvan (máx. 60 s). */
export async function waitForNodes(expected: string[], online: () => Promise<string[]>, timeoutMs = 60_000, stepMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const now = new Set(await online());
    if (expected.every((id) => now.has(id))) return;
    await Bun.sleep(stepMs);
  }
}

/** Pide el reinicio al quedar libre y espera a que `done` diga que ha vuelto (como mucho 40 min). */
async function restartHub(done: (p: Probe) => boolean): Promise<void> {
  const asked = await hubCall<{ busySessions: number }>("hub.restart", { whenIdle: true }).catch(() => null);
  if (!asked) {
    run(["systemctl", "--user", "restart", "potion-hub"]);
    // systemctl espera a que el hub vuelva: la caída ya pasó, aunque ninguna sonda la vea.
    done({ up: false });
  } else if (asked.busySessions) console.log(`Waiting for ${asked.busySessions} running session(s) before restarting…`);
  const deadline = Date.now() + 40 * 60_000;
  while (Date.now() < deadline) {
    await Bun.sleep(3000);
    if (done(await probe())) return;
  }
  throw new Error("The hub did not come back with the new version in 40 min.");
}

/**
 * Comandos del paso «gates»: se leen de `<repo>/.potion/harness.json` (los que el
 * despliegue corre: todo menos app, GPUI y e2e con navegador). Si el harness cambia
 * un comando, el deploy lo hereda; `bun test` a secas en web/ no vuelve a colarse
 * porque la web trae `bun test src scripts` (los specs de Playwright viven en e2e/).
 */
const DEPLOY_GATES = ["invariants", "hub typecheck", "hub tests", "web typecheck", "web tests"];

export function gateCommands(repo: string): { cmd: string[]; cwd: string }[] {
  const harness = JSON.parse(readFileSync(join(repo, ".potion", "harness.json"), "utf8")) as {
    gates: { name: string; run: string; cwd?: string }[];
  };
  const byName = new Map(harness.gates.map((g) => [g.name, g]));
  const out: { cmd: string[]; cwd: string }[] = [];
  for (const name of DEPLOY_GATES) {
    const g = byName.get(name);
    if (!g) throw new Error(`el harness no trae el gate "${name}": el deploy no sabe qué correr.`);
    if (!hasWeb(repo) && (name === "web typecheck" || name === "web tests")) continue;
    const cwd = g.cwd ? join(repo, g.cwd) : repo;
    for (const part of g.run.split("&&").map((s) => s.trim()).filter(Boolean)) out.push({ cmd: part.split(/\s+/), cwd });
  }
  return out;
}

export async function deploy(
  o: DeployOptions,
  repo = resolve(import.meta.dir, ".."),
  deps: DeployDeps = {},
): Promise<DeployStatus> {
  const runner = deps.run ?? run;
  const hubBuilder = deps.buildHub ?? buildHub;
  const status: DeployStatus = { state: "running", startedAt: Date.now(), from: await runningCommit() };
  const step = (s: DeployStep) => {
    status.step = s;
    writeStatus(status);
    console.log(`\n== ${s}`);
  };
  const release = takeLock();
  try {
    const hubBin = join(o.bin, "potion-hub");
    const tauriBin = join(o.bin, "potion-tauri");
    if (o.rollback) {
      step("rollback");
      // No se ejecuta el binario viejo para saber su commit: uno anterior a 0050 no conoce --version y arrancaría un hub.
      for (const b of [hubBin, tauriBin]) if (existsSync(`${b}.prev`)) copyFileSync(`${b}.prev`, b);
      const webPrev = `${webDistTarget(o.bin)}.prev`;
      if (existsSync(webPrev)) {
        rmSync(webDistTarget(o.bin), { recursive: true, force: true });
        cpSync(webPrev, webDistTarget(o.bin), { recursive: true });
      }
      restoreLegacyDesktopEntry();
    } else {
      step("update");
      if (runner(["git", "status", "--porcelain"], repo)) throw new Error(`${repo} has uncommitted changes: deploy from a clean clone.`);
      runner(["git", "checkout", o.ref], repo);
      runner(["git", "fetch", "origin", o.ref], repo);
      runner(["git", "merge", "--ff-only", `origin/${o.ref}`], repo);
      status.commit = runner(["git", "rev-parse", "--short", "HEAD"], repo);
      step("deps");
      runner(["bun", "install", "--frozen-lockfile"], join(repo, "hub"));
      if (hasWeb(repo)) runner(["bun", "install", "--frozen-lockfile"], join(repo, "web"));
      if (o.gates) {
        step("gates");
        for (const g of gateCommands(repo)) runner(g.cmd, g.cwd);
      }
      step("build");
      mkdirSync(o.bin, { recursive: true });
      if (hasWeb(repo)) runner(["bun", "run", "build"], join(repo, "web"));
      hubBuilder(repo, `${hubBin}.new`, status.commit);
      if (!runner([`${hubBin}.new`, "--version"]).includes(status.commit)) throw new Error("The new hub binary doesn't report the expected commit.");
      let desktopBin: string | undefined;
      if (o.desktop) {
        step("desktop");
        desktopBin = buildDesktop(repo, runner);
      }
      step("install");
      // La app se instala antes del hub: si `--install-desktop` falla (p. ej. sin DISPLAY), el hub en disco no cambia.
      if (o.desktop && desktopBin) installDesktop(desktopBin, o.bin, runner);
      swap(`${hubBin}.new`, hubBin);
      if (hasWeb(repo)) installWebDist(repo, o.bin);
    }
    if (o.restart) {
      const nodesBefore = o.nodes ? await onlineNodes() : [];
      step("restart");
      // Rollback: vale cualquier hub que no sea el de antes; despliegue: el del commit nuevo.
      await restartHub(backCheck(o.rollback, status.commit));
      if (o.rollback) status.commit = (await runningCommit()) ?? "pre-0050";
      if (o.nodes) {
        await waitForNodes(nodesBefore, onlineNodes);
        step("nodes");
        const nodes = await hubCall<{ name: string; result: string; error?: string }[]>("nodes.update", {}).catch(() => []);
        status.nodes = nodes.map(({ name, result, error }) => ({ name, result, ...(error ? { error } : {}) }));
        for (const n of status.nodes) console.log(`${n.name}: ${n.result}${n.error ? ` (${n.error})` : ""}`);
      }
    }
    Object.assign(status, { state: "done", endedAt: Date.now() });
  } catch (err) {
    Object.assign(status, { state: "failed", endedAt: Date.now(), error: err instanceof Error ? err.message : String(err) });
  } finally {
    writeStatus(status);
    release();
  }
  return status;
}

if (import.meta.main) {
  const s = await deploy(parseArgs(process.argv.slice(2)));
  console.log(s.state === "done" ? `\nDeployed ${s.commit} (was ${s.from ?? "?"}).` : `\nDeploy failed at "${s.step}": ${s.error}`);
  process.exit(s.state === "done" ? 0 : 1);
}
