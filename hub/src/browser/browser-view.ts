import type { BrowserTab, ClientPayload } from "../protocol/index.ts";
import { pressKey } from "./browser-keys.ts";
import type { Cdp, CdpEvent } from "./cdp-client.ts";

export type BrowserFrame = { targetId: string; data: string; width: number; height: number };
export type BrowserViewEvents = { changed(): void; frame(f: BrowserFrame): void };
type Viewport = { width: number; height: number };
type TargetInfo = { targetId: string; type: string; url: string; title: string };

/**
 * Lo que la app ve y toca de un Chromium: pestañas, pestaña activa, fotogramas (`Page.startScreencast`)
 * e input. El agente usa el mismo navegador con su propio cliente CDP (chrome-devtools-mcp), así que
 * las pestañas que abre o cierra él aparecen aquí por `Target.setDiscoverTargets`.
 */
export class BrowserView {
  private readonly tabs = new Map<string, BrowserTab>();
  private readonly sessions = new Map<string, Promise<string>>();
  private active: string | null = null;
  private viewport: Viewport | null = null;
  private casting: { targetId: string; sessionId: string } | null = null;

  constructor(
    private readonly cdp: Cdp,
    private readonly on: BrowserViewEvents,
  ) {
    cdp.onEvent((e) => void this.handle(e).catch(() => {}));
  }

  async init(): Promise<void> {
    await this.cdp.send("Target.setDiscoverTargets", { discover: true });
    const { targetInfos } = await this.cdp.send<{ targetInfos: TargetInfo[] }>("Target.getTargets");
    for (const t of targetInfos) if (t.type === "page") this.tabs.set(t.targetId, tab(t));
    this.active = [...this.tabs.keys()].at(-1) ?? null;
    this.on.changed();
  }

  get state(): { tabs: BrowserTab[]; activeTargetId: string | null } {
    return { tabs: [...this.tabs.values()], activeTargetId: this.active };
  }

  /** Alguien mira: fotogramas de la pestaña activa al tamaño de su vista. */
  async watch(viewport: Viewport): Promise<void> {
    const same = this.viewport?.width === viewport.width && this.viewport?.height === viewport.height;
    this.viewport = viewport;
    if (!same || this.casting?.targetId !== this.active) await this.restartCast();
  }

  async unwatch(): Promise<void> {
    this.viewport = null;
    await this.stopCast();
  }

  async select(targetId: string): Promise<void> {
    if (!this.tabs.has(targetId)) throw new Error("That tab is closed.");
    this.active = targetId;
    await this.cdp.send("Target.activateTarget", { targetId });
    this.on.changed();
    if (this.viewport) await this.restartCast();
  }

  /** Abre `url` en la pestaña activa, o en una nueva si no hay ninguna. */
  async navigate(url: string): Promise<void> {
    if (!this.active) {
      const { targetId } = await this.cdp.send<{ targetId: string }>("Target.createTarget", { url });
      this.active = targetId;
      return;
    }
    await this.cdp.send("Page.navigate", { url }, await this.session(this.active));
  }

  /** Lleva una pestaña concreta a `url` (p. ej. la versión nueva de un artefacto). */
  async navigateTab(targetId: string, url: string): Promise<void> {
    await this.cdp.send("Page.navigate", { url }, await this.session(targetId));
  }

  async history(action: "back" | "forward" | "reload"): Promise<void> {
    const sid = await this.session(this.require());
    if (action === "reload") return void (await this.cdp.send("Page.reload", {}, sid));
    const h = await this.cdp.send<{ currentIndex: number; entries: { id: number }[] }>("Page.getNavigationHistory", {}, sid);
    const entry = h.entries[h.currentIndex + (action === "back" ? -1 : 1)];
    if (entry) await this.cdp.send("Page.navigateToHistoryEntry", { entryId: entry.id }, sid);
  }

  async mouse(m: Omit<ClientPayload<"browser.mouse">, "projectDir">): Promise<void> {
    await this.cdp.send("Input.dispatchMouseEvent", { ...m }, await this.session(this.require()));
  }

  async key(key: string, text: string | undefined, modifiers: number): Promise<void> {
    await pressKey(this.cdp, await this.session(this.require()), key, text, modifiers);
  }

  private require(): string {
    if (!this.active) throw new Error("There is no open tab.");
    return this.active;
  }

  /** Sesión CDP plana con la pestaña (una por pestaña y conexión). */
  private session(targetId: string): Promise<string> {
    let s = this.sessions.get(targetId);
    if (!s) {
      s = this.cdp.send<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true }).then(async ({ sessionId }) => {
        await this.cdp.send("Page.enable", {}, sessionId);
        return sessionId;
      });
      s.catch(() => this.sessions.delete(targetId));
      this.sessions.set(targetId, s);
    }
    return s;
  }

  private async restartCast(): Promise<void> {
    await this.stopCast();
    const targetId = this.active;
    const vp = this.viewport;
    if (!targetId || !vp) return;
    const sessionId = await this.session(targetId);
    await this.cdp.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: false }, sessionId);
    await this.cdp.send("Page.startScreencast", { format: "jpeg", quality: 70, maxWidth: vp.width, maxHeight: vp.height }, sessionId);
    this.casting = { targetId, sessionId };
  }

  private async stopCast(): Promise<void> {
    const c = this.casting;
    this.casting = null;
    if (c) await this.cdp.send("Page.stopScreencast", {}, c.sessionId).catch(() => {});
  }

  private async handle(e: CdpEvent): Promise<void> {
    const p = e.params as Record<string, never>;
    switch (e.method) {
      case "Page.screencastFrame": {
        await this.cdp.send("Page.screencastFrameAck", { sessionId: p.sessionId }, e.sessionId);
        const c = this.casting;
        if (!c || c.sessionId !== e.sessionId) return;
        const meta = p.metadata as { deviceWidth: number; deviceHeight: number };
        this.on.frame({ targetId: c.targetId, data: p.data, width: meta.deviceWidth, height: meta.deviceHeight });
        return;
      }
      case "Target.targetCreated":
      case "Target.targetInfoChanged": {
        const t = p.targetInfo as TargetInfo;
        if (t.type !== "page") return;
        const isNew = !this.tabs.has(t.targetId);
        this.tabs.set(t.targetId, tab(t));
        if (isNew) this.active = t.targetId; // la pestaña que acaba de abrir alguien pasa al frente
        this.on.changed();
        if (isNew && this.viewport) await this.restartCast();
        return;
      }
      case "Target.targetDestroyed": {
        const id = p.targetId as string;
        if (!this.tabs.delete(id)) return;
        this.sessions.delete(id);
        if (this.active === id) {
          this.active = [...this.tabs.keys()].at(-1) ?? null;
          if (this.casting?.targetId === id) this.casting = null;
          if (this.viewport) await this.restartCast();
        }
        this.on.changed();
      }
    }
  }
}

const tab = (t: TargetInfo): BrowserTab => ({ targetId: t.targetId, url: t.url, title: t.title });
