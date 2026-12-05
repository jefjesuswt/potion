import type { HubBus } from "../hub-events.ts";
import type { SessionState } from "../protocol/index.ts";

/** Estados en los que una sesión está trabajando: reiniciar ahí cortaría al agente a media respuesta. */
const BUSY: ReadonlySet<SessionState> = new Set(["starting", "running"]);
const POLL_MS = 2000;
const MAX_WAIT_MS = 30 * 60_000;

export type RestartCoordinatorDeps = {
  bus: Pick<HubBus, "emit">;
  /** Estado de cada sesión del hub. */
  states: () => SessionState[];
  /** Cierra el hub y sale con 75 (systemd lo vuelve a levantar). */
  restart: () => void;
  pollMs?: number;
  maxWaitMs?: number;
};

/**
 * `hub.restart` (docs/decisions/0050-autodespliegue.md): espera a que ninguna sesión esté arrancando o
 * generando (como mucho 30 min), avisa a los clientes y reinicia. Pedirlo dos veces no programa dos.
 */
export class RestartCoordinator {
  private pending = false;

  constructor(private readonly d: RestartCoordinatorDeps) {}

  busy(): number {
    return this.d.states().filter((s) => BUSY.has(s)).length;
  }

  request(whenIdle: boolean): { busySessions: number } {
    const busySessions = this.busy();
    if (this.pending) return { busySessions };
    this.pending = true;
    if (!whenIdle || busySessions === 0) {
      this.go();
      return { busySessions };
    }
    this.d.bus.emit("notice", { level: "info", message: `The hub will restart to update when ${busySessions} running session(s) finish.` });
    const deadline = Date.now() + (this.d.maxWaitMs ?? MAX_WAIT_MS);
    const timer = setInterval(() => {
      if (this.busy() > 0 && Date.now() < deadline) return;
      clearInterval(timer);
      this.go();
    }, this.d.pollMs ?? POLL_MS);
    return { busySessions };
  }

  private go(): void {
    this.d.bus.emit("notice", { level: "info", message: "Restarting the hub to update…" });
    // Deja salir el aviso y la respuesta a `hub.restart` antes de cerrar.
    setTimeout(() => this.d.restart(), 300);
  }
}
