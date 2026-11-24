import type { AgentSession } from "../runtime/agent-runtime.ts";

/**
 * Una sesión con proceso vivo: el AgentSession del runtime más quien espera el fin de su turno.
 * Al detenerla se liberan sus esperas y sus temporizadores.
 */
export class LiveSession {
  private readonly turnWaiters = new Set<() => void>();

  constructor(
    readonly agent: AgentSession,
    /** Runtime al que pertenece esta sesión ("claude", "opencode", "agy"…): ocupa hueco en el límite de su runtime. */
    readonly runtime = "claude",
  ) {}

  /** Se resuelve con el próximo fin de turno, o al vencer el plazo. */
  whenTurnEnds(timeoutMs: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.turnWaiters.delete(done);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      this.turnWaiters.add(done);
    });
  }

  turnEnded(): void {
    for (const done of [...this.turnWaiters]) done();
  }

  stop(): void {
    this.turnEnded();
    this.agent.stop();
  }
}
