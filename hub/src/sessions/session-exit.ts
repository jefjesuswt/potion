import type { Persona } from "../personas/persona.ts";
import type { PersonaRepository } from "../personas/persona-repository.ts";
import type { Actor, TurnOrigin, TurnSource } from "../protocol/index.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { SessionRecord, SessionRepository } from "../store/session-repository.ts";
import type { StoredAttachment } from "../attachments/attachment-store.ts";
import type { LiveSession } from "./live-session.ts";
import type { LiveSessions } from "./live-sessions.ts";
import type { SessionAccess } from "./session-access.ts";
import type { SessionEventRecorder } from "./session-event-recorder.ts";
import type { SessionScheduler } from "./session-scheduler.ts";
import type { SessionStatus } from "./session-status.ts";
import { COORDINATOR_STOP_REASON, HUB_INITIATED_STOP_REASON, PAUSED_STOP_REASON, USER_STOP_REASON, exitStopReason, isKilledExit, type LastTurn } from "./stop-reason.ts";
import { withContextLine } from "../protocol/turn-origin.ts";

/** Un mensaje ya registrado y entregado al runtime que puede no haberse llegado a procesar. */
export type PendingDelivery = {
  text: string;
  mode: "steer" | "queue";
  origin?: TurnOrigin;
  source?: TurnSource;
  files: StoredAttachment[];
};

type TrackedDelivery = PendingDelivery & { turnsLeft: number };

export type SessionExitDeps = {
  sessions: SessionRepository;
  personas: Pick<PersonaRepository, "get">;
  access: Pick<SessionAccess, "controllable">;
  recorder: Pick<SessionEventRecorder, "record">;
  permissions: Pick<PermissionBroker, "expireForSession">;
  status: SessionStatus;
  scheduler: Pick<SessionScheduler, "remove">;
  live: LiveSessions;
  /** Reanudación: relanza con el runtime guardado y devuelve la sesión viva. */
  resume(record: SessionRecord, persona: Persona): LiveSession;
  /** Vacía la cola cuando una sesión libera hueco. */
  drainer: { drain(): void };
};

export type StopOptions = { drain?: boolean; actor?: Actor; pause?: boolean; reason?: string };

/**
 * Final de una sesión: por qué se paró, el mensaje que la caída pudo llevarse y la limpieza común.
 * Vive aparte de SessionService para que este no crezca con el ciclo de vida (CLAUDE.md, SRP).
 */
export class SessionExit {
  /** Último mensaje entregado sin turno propio: si el proceso muere, se reenvía. */
  private readonly pendingDelivery = new Map<string, TrackedDelivery>();
  /** Último turno de cada sesión: distingue un fin normal de maxTurns al morir el proceso. */
  private readonly lastTurn = new Map<string, LastTurn>();
  /** Relanzados seguidos sin un turno completo; evita un bucle si el runtime muere al arrancar. */
  private readonly reviveAttempts = new Map<string, number>();

  constructor(private readonly d: SessionExitDeps) {}

  /** `busy` = el mensaje espera detrás de un turno en curso (queue) y necesita dos turn_end. */
  trackDelivery(sessionId: string, pending: PendingDelivery, busy: boolean): void {
    this.pendingDelivery.set(sessionId, { ...pending, turnsLeft: pending.mode === "queue" && busy ? 2 : 1 });
  }

  /** Guarda el último turno para distinguir finished de maxTurns al morir el proceso. */
  trackTurn(sessionId: string, turn: LastTurn): void {
    this.lastTurn.set(sessionId, turn);
  }

  /** Un turno terminó: el mensaje pendiente ya se entregó (o le queda uno si iba detrás de otro turno). */
  turnEnded(sessionId: string): void {
    this.reviveAttempts.delete(sessionId);
    const pending = this.pendingDelivery.get(sessionId);
    if (!pending) return;
    if (pending.turnsLeft <= 1) this.pendingDelivery.delete(sessionId);
    else this.pendingDelivery.set(sessionId, { ...pending, turnsLeft: pending.turnsLeft - 1 });
  }

  /** Al detenerla a mano (o pausarla) el mensaje pendiente no se revive. */
  forget(sessionId: string): void {
    this.pendingDelivery.delete(sessionId);
    this.lastTurn.delete(sessionId);
    this.reviveAttempts.delete(sessionId);
  }

  /** Detiene una sesión (o la saca de la cola) y guarda el motivo. */
  stop(sessionId: string, opts: StopOptions = {}): void {
    this.d.access.controllable(sessionId, opts.actor ?? { kind: "human" });
    this.d.scheduler.remove(sessionId);
    const session = this.d.live.get(sessionId);
    this.d.live.delete(sessionId);
    this.forget(sessionId);
    this.d.permissions.expireForSession(sessionId);
    session?.stop();
    const reason =
      opts.reason ??
      (opts.pause
        ? PAUSED_STOP_REASON
        : opts.actor?.kind === "session"
          ? COORDINATOR_STOP_REASON
          : opts.actor?.kind === "human"
            ? USER_STOP_REASON
            : HUB_INITIATED_STOP_REASON);
    this.d.status.signal(sessionId, "stopped", reason);
    if (session && opts.drain !== false) this.d.drainer.drain();
  }

  /** El proceso terminó solo (o se cayó). Si la detuvimos nosotros, ya no está en `live` y no se hace nada. */
  onProcessExit(sessionId: string, error?: string): void {
    if (!this.d.live.delete(sessionId)) return;
    this.d.permissions.expireForSession(sessionId);
    // Un mensaje entregado sin turno propio se perdió con el proceso: se relanza y se reenvía
    // (sin duplicarlo en el historial). Un kill (OOM) se reintenta dos veces; el resto, una.
    const pending = this.pendingDelivery.get(sessionId);
    this.pendingDelivery.delete(sessionId);
    const attempts = this.reviveAttempts.get(sessionId) ?? 0;
    if (pending && attempts < (isKilledExit(error) ? 2 : 1)) {
      this.reviveAttempts.set(sessionId, attempts + 1);
      if (this.reviveWithPending(sessionId, pending)) return;
    }
    const persona = this.personaFor(sessionId);
    const reason = exitStopReason(error, this.lastTurn.get(sessionId), persona?.maxTurns ?? 0);
    this.lastTurn.delete(sessionId);
    this.reviveAttempts.delete(sessionId);
    this.markEnded(sessionId, error, reason);
    this.d.drainer.drain();
  }

  /** Relanza una sesión cuyo proceso murió con un mensaje pendiente; el mensaje ya está en el historial. */
  private reviveWithPending(sessionId: string, pending: PendingDelivery): boolean {
    const record = this.d.sessions.get(sessionId);
    const persona = this.personaFor(sessionId);
    if (!record || !persona) return false;
    try {
      const session = this.d.resume(record, persona);
      session.agent.send(pendingText(pending), pending.mode, pending.files);
      // El relanzado arranca libre: el mensaje inicia un turno propio.
      this.pendingDelivery.set(sessionId, { ...pending, turnsLeft: 1 });
      this.d.status.signal(sessionId, "message_sent");
      return true;
    } catch {
      // No se pudo relanzar: se limpia y el llamador deja la sesión parada con el motivo original.
      this.d.live.get(sessionId)?.stop();
      this.d.live.delete(sessionId);
      return false;
    }
  }

  /** Una sesión no pudo arrancar (desde la cola o al reanudar): termina en error con su motivo. */
  failToStart(sessionId: string, what: string, err: unknown): void {
    this.d.live.get(sessionId)?.stop();
    this.d.live.delete(sessionId);
    const message = `${what}: ${(err as Error).message}`;
    this.markEnded(sessionId, message, message);
  }

  /** Limpieza común al terminar una sesión: permisos caducados, error registrado y estado final. */
  private markEnded(sessionId: string, error?: string, stopReason?: string): void {
    this.d.permissions.expireForSession(sessionId);
    if (error) this.d.recorder.record(sessionId, { kind: "runtime_error", message: error });
    this.d.status.signal(sessionId, error ? "failed" : "stopped", stopReason);
  }

  private personaFor(sessionId: string): Persona | null {
    const record = this.d.sessions.get(sessionId);
    return record ? this.d.personas.get(record.personaId) : null;
  }
}

/** El mensaje va con la línea de contexto de su origen, igual que cuando se entregó. */
function pendingText(pending: PendingDelivery): string {
  return withContextLine(pending.text, pending.origin, pending.source);
}
