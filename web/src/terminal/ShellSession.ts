// Une el emulador (pinta) con la shell del hub (ejecuta), como ShellSession.kt:
// `terminal.output` entra al emulador y lo tecleado sale como `terminal.input`.
import type { HubClient } from "../client/hub.ts";
import type { HubRequest } from "../client/hub-request.ts";

/** Lo que se usa de xterm (los tests pasan uno falso). */
export interface ShellScreen {
  readonly cols: number;
  readonly rows: number;
  reset(): void;
  write(data: string, done?: () => void): void;
}

export type ShellState = { phase: "opening" | "open" | "ended" } | { phase: "error"; message: string };

type Info = { terminalId: string; shell: string; backlog: string };
export type IdStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** En localStorage: recargar la página o volver a abrir la app retoma la misma shell, y
 * no deja huérfanas (el hub admite 8 a la vez). */
export const SHELL_KEY = "potion_terminal_id";

/** De una en una: abrir y cerrar el panel muy rápido no debe crear dos shells. */
let queue: Promise<unknown> = Promise.resolve();

export class ShellSession {
  state: ShellState = { phase: "opening" };
  private id: string | null = null;
  /** Cada attach/detach invalida la respuesta de los anteriores. */
  private turn = 0;
  private size = "";
  /** Al repintar lo guardado, xterm contesta a las consultas viejas (posición del cursor…): no se mandan. */
  private replaying = false;
  private readonly off: () => void;

  constructor(
    private readonly screen: ShellScreen,
    private readonly request: HubRequest,
    subscribe: HubClient["subscribe"],
    private readonly onState: (s: ShellState) => void,
    private readonly store: IdStore = window.localStorage,
  ) {
    this.off = subscribe((e) => {
      const p = e.payload as { terminalId?: string; data?: string } | undefined;
      // Lo que llega antes del ack ya viene en su `backlog`.
      if (!this.id || p?.terminalId !== this.id) return;
      if (e.type === "terminal.output") this.screen.write(p.data ?? "");
      if (e.type === "terminal.exit") {
        this.store.removeItem(SHELL_KEY);
        this.id = null;
        this.set({ phase: "ended" });
      }
    });
  }

  /** Abre la shell, o retoma la guardada si sigue viva, y repinta lo último que mostró. */
  async attach(): Promise<void> {
    const turn = ++this.turn;
    this.id = null;
    this.set({ phase: "opening" });
    const run = queue.then(async () => {
      if (turn !== this.turn) return;
      const size = this.currentSize();
      const info = await this.request<Info>("terminal.open", { ...size, terminalId: this.store.getItem(SHELL_KEY) ?? undefined });
      this.store.setItem(SHELL_KEY, info.terminalId);
      if (turn !== this.turn) return;
      this.id = info.terminalId;
      this.size = JSON.stringify(size);
      this.screen.reset();
      this.replaying = true;
      this.screen.write(info.backlog, () => (this.replaying = false));
      this.set({ phase: "open" });
      this.resize();
    });
    queue = run.catch(() => undefined);
    try {
      await run;
    } catch (e) {
      if (turn === this.turn) this.set({ phase: "error", message: e instanceof Error ? e.message : "Couldn't open the terminal." });
    }
  }

  /** Sin conexión: lo que se teclee se pierde, no se guarda para ejecutarlo más tarde. */
  detach(): void {
    this.turn++;
    this.id = null;
  }

  send(data: string): void {
    if (!this.id || this.replaying) return;
    void this.request("terminal.input", { terminalId: this.id, data }).catch(() => undefined);
  }

  resize(): void {
    const size = this.currentSize();
    if (!this.id || JSON.stringify(size) === this.size) return;
    this.size = JSON.stringify(size);
    void this.request("terminal.resize", { terminalId: this.id, ...size }).catch(() => undefined);
  }

  /** Cierra la vista; la shell sigue viva en el hub. */
  dispose(): void {
    this.detach();
    this.off();
  }

  /** El hub no acepta menos de 2×2. */
  private currentSize(): { cols: number; rows: number } {
    return { cols: Math.max(2, this.screen.cols), rows: Math.max(2, this.screen.rows) };
  }

  private set(s: ShellState): void {
    this.state = s;
    this.onState(s);
  }
}
