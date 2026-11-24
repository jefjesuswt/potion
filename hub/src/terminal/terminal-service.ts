import { randomUUID } from "node:crypto";
import type { HubBus } from "../hub-events.ts";
import type { TerminalInfo } from "../protocol/index.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { Pty, PtySpawn } from "./pty.ts";

/** Lo que se guarda de la salida para repintar al reengancharse. */
const BACKLOG_MAX = 64 * 1024;
/** ponytail: tope fijo de shells abiertas; configurable si hace falta más. */
const MAX_TERMINALS = 8;

type Open = { shell: string; pty: Pty; backlog: string };

/**
 * Shells interactivas del equipo del hub para la app (docs/decisions/0032). Viven hasta que la app las
 * cierra o la shell termina, así que sobreviven a una reconexión. La salida se emite por el bus
 * (`terminal.output`) y solo llega a clientes autenticados.
 */
export class TerminalService {
  private readonly open = new Map<string, Open>();

  constructor(
    private readonly spawn: PtySpawn,
    private readonly bus: HubBus,
  ) {}

  /** Abre una shell nueva, o devuelve la de `terminalId` (redimensionada) si sigue viva. */
  attach(size: { cols: number; rows: number }, terminalId?: string): TerminalInfo {
    const existing = terminalId ? this.open.get(terminalId) : undefined;
    if (terminalId && existing) {
      existing.pty.resize(size.cols, size.rows);
      return { terminalId, shell: existing.shell, backlog: existing.backlog };
    }
    if (this.open.size >= MAX_TERMINALS) throw new DomainError("capacity", `There are already ${MAX_TERMINALS} terminals open. Close one first.`);
    const id = randomUUID();
    const { shell, pty } = this.spawn({
      ...size,
      onData: (data) => {
        const t = this.open.get(id);
        if (t) t.backlog = (t.backlog + data).slice(-BACKLOG_MAX);
        this.bus.emit("terminal.output", { terminalId: id, data });
      },
      onExit: (exitCode) => {
        if (this.open.delete(id)) this.bus.emit("terminal.exit", { terminalId: id, exitCode });
      },
    });
    this.open.set(id, { shell, pty, backlog: "" });
    return { terminalId: id, shell, backlog: "" };
  }

  write(terminalId: string, data: string): void {
    this.get(terminalId).pty.write(data);
  }

  resize(terminalId: string, cols: number, rows: number): void {
    this.get(terminalId).pty.resize(cols, rows);
  }

  close(terminalId: string): void {
    const t = this.get(terminalId);
    this.open.delete(terminalId);
    t.pty.kill();
    this.bus.emit("terminal.exit", { terminalId, exitCode: null });
  }

  closeAll(): void {
    for (const id of [...this.open.keys()]) this.close(id);
  }

  private get(terminalId: string): Open {
    const t = this.open.get(terminalId);
    if (!t) throw new DomainError("not_found", "That terminal is closed.");
    return t;
  }
}
