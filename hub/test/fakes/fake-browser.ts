import type { Cdp, CdpEvent } from "../../src/browser/cdp-client.ts";
import type { LaunchChromium } from "../../src/browser/chromium-process.ts";

type Call = { method: string; params: Record<string, unknown>; sessionId?: string };

/** CDP falso: una pestaña, responde lo justo y guarda cada llamada. `emit` simula eventos del navegador. */
export class FakeCdp implements Cdp {
  readonly calls: Call[] = [];
  private readonly listeners: ((e: CdpEvent) => void)[] = [];
  tabs = [{ targetId: "T1", type: "page", url: "about:blank", title: "" }];

  async send<T>(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<T> {
    this.calls.push({ method, params, sessionId });
    const replies: Record<string, unknown> = {
      "Target.getTargets": { targetInfos: this.tabs },
      "Target.attachToTarget": { sessionId: `S-${params.targetId}` },
      "Target.createTarget": { targetId: "T-new" },
      "Page.getNavigationHistory": { currentIndex: 1, entries: [{ id: 10 }, { id: 11 }, { id: 12 }] },
    };
    return (replies[method] ?? {}) as T;
  }

  onEvent(fn: (e: CdpEvent) => void): void {
    this.listeners.push(fn);
  }

  onClose(): void {}
  close(): void {}

  emit(method: string, params: Record<string, unknown>, sessionId?: string): void {
    this.listeners.forEach((fn) => fn({ method, params, sessionId }));
  }

  called(method: string): Call[] {
    return this.calls.filter((c) => c.method === method);
  }
}

/** Navegador falso para el hub de tests: no arranca Chromium. */
export function fakeBrowser() {
  const cdp = new FakeCdp();
  const launched: string[] = [];
  let exit: (code: number) => void = () => {};
  const launch: LaunchChromium = (profileDir) => {
    launched.push(profileDir);
    return { port: 9999, exited: new Promise<number>((r) => (exit = r)), kill: () => exit(0) };
  };
  return { cdp, launched, launch, connect: async () => cdp, crash: () => exit(1) };
}
