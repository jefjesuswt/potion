import { createHash } from "node:crypto";
import { join } from "node:path";
import type { HubBus } from "../hub-events.ts";
import type { BrowserState } from "../protocol/index.ts";
import { DomainError } from "../shared/domain-error.ts";
import { BrowserView } from "./browser-view.ts";
import { CdpClient, type Cdp } from "./cdp-client.ts";
import { waitForCdp, type ChromiumHandle, type LaunchChromium } from "./chromium-process.ts";

/** La app repite `browser.watch` mientras mira; si deja de hacerlo, se paran los fotogramas. */
const WATCH_LEASE_MS = 60_000;

export type BrowserServiceDeps = {
  launch: LaunchChromium;
  /** Carpeta de perfiles (`~/.potion/browser`): uno por proyecto, así se conservan sesiones iniciadas. */
  profilesDir: string;
  bus: HubBus;
  /** Para tests: conexión CDP falsa. */
  connect?: (port: number) => Promise<Cdp>;
};

type Instance = { handle: ChromiumHandle; ready: Promise<BrowserView>; view: BrowserView | null; lease?: ReturnType<typeof setTimeout> };

/**
 * Un Chromium por carpeta de proyecto, compartido por las sesiones de ese proyecto (vía chrome-devtools-mcp)
 * y la app (vía el hub). Arranca la primera vez que alguien lo pide y vive hasta que se cierra el hub o se cae.
 */
export class BrowserService {
  private readonly open = new Map<string, Instance>();
  private readonly errors = new Map<string, string>();
  private readonly connect: (port: number) => Promise<Cdp>;

  constructor(private readonly d: BrowserServiceDeps) {
    this.connect = d.connect ?? (async (port) => CdpClient.connect(await waitForCdp(port)));
  }

  /** Arranca el navegador del proyecto si hace falta y devuelve su URL CDP (`http://127.0.0.1:<port>`). */
  ensure(projectDir: string): string {
    const existing = this.open.get(projectDir);
    if (existing) return cdpUrl(existing.handle.port);
    let handle: ChromiumHandle;
    try {
      handle = this.d.launch(join(this.d.profilesDir, profileKey(projectDir)));
    } catch (err) {
      this.fail(projectDir, (err as Error).message);
      throw new DomainError("unavailable", (err as Error).message);
    }
    const inst: Instance = { handle, view: null, ready: this.attach(projectDir, handle.port) };
    inst.ready.then((v) => (inst.view = v), (err) => this.stop(projectDir, `Could not attach to Chromium: ${err.message}`));
    this.open.set(projectDir, inst);
    this.errors.delete(projectDir);
    void handle.exited.then(() => this.open.get(projectDir) === inst && this.stop(projectDir, "Chromium exited."));
    return cdpUrl(handle.port);
  }

  async state(projectDir: string, start: boolean): Promise<BrowserState> {
    if (start) this.ensure(projectDir);
    const inst = this.open.get(projectDir);
    if (inst) await inst.ready.catch(() => {});
    return this.snapshot(projectDir);
  }

  /** La vista del proyecto, esperando a que conecte. Falla si no hay navegador. */
  async view(projectDir: string): Promise<BrowserView> {
    const inst = this.open.get(projectDir);
    if (!inst) throw new DomainError("not_found", "No browser open for this project.");
    return inst.ready;
  }

  async watch(projectDir: string, width: number, height: number): Promise<void> {
    const view = await this.view(projectDir);
    const inst = this.open.get(projectDir)!;
    clearTimeout(inst.lease);
    inst.lease = setTimeout(() => void view.unwatch(), WATCH_LEASE_MS);
    await view.watch({ width, height });
  }

  async unwatch(projectDir: string): Promise<void> {
    const inst = this.open.get(projectDir);
    if (!inst) return;
    clearTimeout(inst.lease);
    await (await inst.ready).unwatch();
  }

  /** Proyectos con navegador abierto (para recargar artefactos). */
  get projects(): string[] {
    return [...this.open.keys()];
  }

  closeAll(): void {
    for (const dir of [...this.open.keys()]) this.stop(dir, null);
  }

  private async attach(projectDir: string, port: number): Promise<BrowserView> {
    const cdp = await this.connect(port);
    const view = new BrowserView(cdp, {
      changed: () => this.d.bus.emit("browser.changed", this.snapshot(projectDir)),
      frame: (f) => this.d.bus.emit("browser.frame", { projectDir, ...f }),
    });
    await view.init();
    return view;
  }

  private stop(projectDir: string, error: string | null): void {
    const inst = this.open.get(projectDir);
    if (!inst) return;
    this.open.delete(projectDir);
    clearTimeout(inst.lease);
    inst.handle.kill();
    if (error) this.errors.set(projectDir, error);
    this.d.bus.emit("browser.changed", this.snapshot(projectDir));
  }

  private fail(projectDir: string, error: string): void {
    this.errors.set(projectDir, error);
    this.d.bus.emit("browser.changed", this.snapshot(projectDir));
  }

  private snapshot(projectDir: string): BrowserState {
    const inst = this.open.get(projectDir);
    const view = inst?.view;
    return {
      projectDir,
      running: !!inst,
      tabs: view?.state.tabs ?? [],
      activeTargetId: view?.state.activeTargetId ?? null,
      error: inst ? null : (this.errors.get(projectDir) ?? null),
    };
  }
}

const cdpUrl = (port: number) => `http://127.0.0.1:${port}`;
const profileKey = (projectDir: string) => createHash("sha256").update(projectDir).digest("hex").slice(0, 16);
