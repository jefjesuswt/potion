import type { HubBus } from "../hub-events.ts";
import type { BackgroundCommand, CommandOutput } from "../protocol/index.ts";
import type { CommandReport } from "../runtime/agent-runtime.ts";
import { DomainError } from "../shared/domain-error.ts";

/** ponytail: en memoria y con tope; al reiniciar el hub se pierden (los procesos que las corrían también). */
const MAX_COMMANDS = 100;

type Entry = { command: BackgroundCommand; read?: () => Promise<CommandOutput>; stop?: () => Promise<void> };

/**
 * Comandos que los agentes dejaron corriendo en segundo plano, para la lista del sidebar.
 * Los informa el runtime (RuntimeCallbacks.onCommand); cada cambio sale a la app como `command.changed`.
 */
export class BackgroundCommands {
  private readonly commands = new Map<string, Entry>();

  constructor(
    private readonly bus: HubBus,
    private readonly now: () => number = Date.now,
  ) {}

  list(): BackgroundCommand[] {
    return [...this.commands.values()].map((e) => e.command).sort((a, b) => b.startedAt - a.startedAt);
  }

  report(sessionId: string, r: CommandReport, read?: () => Promise<CommandOutput>, stop?: () => Promise<void>): void {
    const k = key(sessionId, r.commandId);
    const prev = this.commands.get(k);
    if (!prev && r.status !== "running") return; // un comando que no vimos empezar (p. ej. en primer plano)
    const status = r.status ?? prev!.command.status;
    const command: BackgroundCommand = {
      sessionId,
      commandId: r.commandId,
      description: r.description ?? prev?.command.description ?? "",
      status,
      startedAt: prev?.command.startedAt ?? this.now(),
      endedAt: status === "running" ? null : (prev?.command.endedAt ?? this.now()),
    };
    this.commands.set(k, { command, read: read ?? prev?.read, stop: status === "running" ? (stop ?? prev?.stop) : undefined });
    this.prune();
    this.bus.emit("command.changed", command);
  }

  /** Detiene un comando en curso (idempotente si ya acabó). */
  async stop(sessionId: string, commandId: string): Promise<BackgroundCommand> {
    const entry = this.commands.get(key(sessionId, commandId));
    if (!entry) throw new DomainError("not_found", "Command not found.");
    if (entry.command.status !== "running") return entry.command;
    if (!entry.stop) throw new DomainError("invalid", "This command can't be stopped.");
    await entry.stop();
    this.report(sessionId, { commandId, status: "stopped" });
    return this.commands.get(key(sessionId, commandId))!.command;
  }

  /** El proceso de la sesión terminó: sus comandos vivos mueren con él y ya no se puede leer su salida. */
  sessionEnded(sessionId: string): void {
    for (const e of [...this.commands.values()]) {
      if (e.command.sessionId !== sessionId) continue;
      e.read = undefined;
      e.stop = undefined;
      if (e.command.status === "running") this.report(sessionId, { commandId: e.command.commandId, status: "stopped" });
    }
  }

  /** null si la sesión ya no está viva. */
  async output(sessionId: string, commandId: string): Promise<CommandOutput | null> {
    const read = this.commands.get(key(sessionId, commandId))?.read;
    return read ? read() : null;
  }

  private prune(): void {
    const ended = this.list().filter((t) => t.status !== "running").reverse();
    while (this.commands.size > MAX_COMMANDS && ended.length) {
      const c = ended.shift()!;
      this.commands.delete(key(c.sessionId, c.commandId));
    }
  }
}

const key = (sessionId: string, commandId: string) => `${sessionId}:${commandId}`;
