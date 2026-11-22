import { basename } from "node:path";
import { existsSync, statSync } from "node:fs";
import type { SessionState, SessionSummary } from "../protocol/index.ts";
import type { HubBus } from "../hub-events.ts";
import type { PersonaRepository } from "../personas/persona-repository.ts";
import type { Persona } from "../personas/persona.ts";
import { composePersonaPrompt } from "../personas/prompt-composer.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { QuotaMeter } from "../quota/quota-meter.ts";
import type { AgentRuntime, AgentSession, RuntimeCallbacks } from "../runtime/agent-runtime.ts";
import type { EventRepository, StoredEvent } from "../store/event-repository.ts";
import type { SessionRecord, SessionRepository } from "../store/session-repository.ts";
import type { CapacityGuard } from "./capacity-guard.ts";
import type { SessionEventRecorder } from "./session-event-recorder.ts";
import { nextState, type SessionSignal } from "./session-state.ts";
import { SessionQueue } from "./session-queue.ts";
import { DomainError } from "../shared/domain-error.ts";

const INTERRUPT_TURN_END_TIMEOUT_MS = 5_000;

export class SessionError extends DomainError {
  constructor(code: "not_found" | "capacity" | "invalid" | "not_live", message: string) {
    super(code, message);
  }
}

export type SessionServiceDeps = {
  sessions: SessionRepository;
  events: EventRepository;
  personas: PersonaRepository;
  runtime: AgentRuntime;
  permissions: PermissionBroker;
  quota: QuotaMeter;
  recorder: SessionEventRecorder;
  capacity: CapacityGuard;
  bus: HubBus;
  newId?: () => string;
  now?: () => number;
};

/**
 * Casos de uso de las sesiones: arrancar, enviar, interrumpir, detener, listar e historial.
 * No sabe de WebSocket ni del SDK: habla con el runtime a través de AgentRuntime.
 */
export class SessionService {
  private readonly live = new Map<string, AgentSession>();
  private readonly turnEndWaiters = new Map<string, Array<() => void>>();
  private readonly queue = new SessionQueue();
  private readonly newId: () => string;
  private readonly now: () => number;

  constructor(private readonly d: SessionServiceDeps) {
    this.newId = d.newId ?? (() => crypto.randomUUID());
    this.now = d.now ?? Date.now;
  }

  start(input: { personaId: string; projectDir: string; title?: string; text?: string }): SessionSummary {
    const persona = this.requirePersona(input.personaId);
    if (!existsSync(input.projectDir) || !statSync(input.projectDir).isDirectory()) {
      throw new SessionError("invalid", `El proyecto no existe: ${input.projectDir}`);
    }
    const capacity = this.d.capacity.check(this.live.size);
    // Sin hueco: se encola solo si hay alguna sesión viva que lo vaya a liberar.
    if (!capacity.ok && this.live.size === 0) throw new SessionError("capacity", capacity.reason);
    const now = this.now();
    const record: SessionRecord = {
      id: this.newId(),
      personaId: persona.id,
      projectDir: input.projectDir,
      title: input.title?.trim() || `${persona.name} · ${basename(input.projectDir)}`,
      state: capacity.ok ? "starting" : "queued",
      runtimeSessionId: null,
      createdAt: now,
      updatedAt: now,
    };
    this.d.sessions.insert(record);
    if (capacity.ok) {
      this.begin(record, persona, input.text);
    } else {
      const position = this.queue.enqueue({ sessionId: record.id, text: input.text });
      this.d.bus.emit("notice", { level: "info", message: `${record.title}: en cola (posición ${position}). ${capacity.reason}` });
    }
    return this.summary(record.id);
  }

  /** Si la sesión no está viva (p. ej. tras reiniciar el hub), se reanuda con el runtime. */
  send(sessionId: string, text: string, mode: "steer" | "queue"): void {
    if (this.requireRecord(sessionId).state === "queued") {
      throw new SessionError("not_live", "La sesión está en cola; arrancará cuando haya hueco.");
    }
    const session = this.liveOrResume(sessionId);
    this.d.recorder.record(sessionId, { kind: "user_message", text, mode });
    session.send(text, mode);
    this.signal(sessionId, "message_sent");
  }

  async interrupt(sessionId: string, text?: string): Promise<void> {
    const session = this.live.get(sessionId);
    if (!session) throw new SessionError("not_live", "La sesión no está activa.");
    const wasWorking = this.requireRecord(sessionId).state !== "idle";
    // Registrar la espera antes de interrumpir: el turn_end del turno cortado puede llegar enseguida.
    const turnClosed = wasWorking ? this.waitForTurnEnd(sessionId, INTERRUPT_TURN_END_TIMEOUT_MS) : Promise.resolve();
    this.d.permissions.expireForSession(sessionId);
    await session.interrupt();
    await turnClosed;
    if (text) {
      this.d.recorder.record(sessionId, { kind: "user_message", text, mode: "interrupt" });
      session.send(text, "steer");
      this.signal(sessionId, "message_sent");
    }
  }

  stop(sessionId: string): void {
    this.requireRecord(sessionId);
    this.queue.remove(sessionId);
    const session = this.live.get(sessionId);
    this.live.delete(sessionId);
    this.d.permissions.expireForSession(sessionId);
    session?.stop();
    this.signal(sessionId, "stopped");
    if (session) this.drainQueue();
  }

  stopAll(): void {
    for (const id of [...this.live.keys()]) this.stop(id);
  }

  list(personaId?: string): SessionSummary[] {
    return this.d.sessions.list(personaId).map(toSummary);
  }

  history(sessionId: string, afterSeq?: number, limit?: number): StoredEvent[] {
    this.requireRecord(sessionId);
    return this.d.events.forSession(sessionId, afterSeq, limit);
  }

  // ---- internos ----

  private begin(record: SessionRecord, persona: Persona, text?: string): void {
    this.launch(record, persona);
    if (text) this.send(record.id, text, "steer");
    else this.setState(record.id, "idle");
  }

  /** Arranca sesiones encoladas mientras haya capacidad. */
  private drainQueue(): void {
    while (this.queue.size && this.d.capacity.check(this.live.size).ok) {
      const next = this.queue.shift()!;
      const record = this.d.sessions.get(next.sessionId);
      if (!record || record.state !== "queued") continue;
      this.signal(record.id, "dequeued");
      this.begin({ ...record, state: "starting" }, this.requirePersona(record.personaId), next.text);
    }
  }

  private launch(record: SessionRecord, persona: Persona): AgentSession {
    const session = this.d.runtime.start(
      {
        persona,
        projectDir: record.projectDir,
        systemPromptAppend: composePersonaPrompt(persona),
        resumeId: record.runtimeSessionId ?? undefined,
      },
      this.callbacksFor(record.id, persona.id),
    );
    this.live.set(record.id, session);
    return session;
  }

  private callbacksFor(sessionId: string, personaId: string): RuntimeCallbacks {
    return {
      onEvent: (event) => {
        this.d.recorder.record(sessionId, event);
        if (event.kind === "turn_end") {
          this.signal(sessionId, "turn_end");
          this.turnEndWaiters.get(sessionId)?.splice(0).forEach((resolve) => resolve());
        }
      },
      onRuntimeSessionId: (id) => this.d.sessions.setRuntimeSessionId(sessionId, id),
      onQuota: (q) => this.d.quota.update(q),
      onExit: (error) => {
        if (!this.live.has(sessionId)) return; // ya detenida a propósito
        this.live.delete(sessionId);
        this.d.permissions.expireForSession(sessionId);
        if (error) this.d.recorder.record(sessionId, { kind: "runtime_error", message: error });
        this.signal(sessionId, error ? "failed" : "stopped");
        this.drainQueue();
      },
      askPermission: async (ask, signal) => {
        this.signal(sessionId, "permission_wait");
        try {
          return await this.d.permissions.request(sessionId, personaId, ask, signal);
        } finally {
          this.signal(sessionId, "permission_done");
        }
      },
    };
  }

  /** Se resuelve con el próximo turn_end de la sesión, o al vencer el plazo. */
  private waitForTurnEnd(sessionId: string, timeoutMs: number): Promise<void> {
    return new Promise((resolve) => {
      const waiters = this.turnEndWaiters.get(sessionId) ?? [];
      const timer = setTimeout(resolve, timeoutMs);
      waiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
      this.turnEndWaiters.set(sessionId, waiters);
    });
  }

  private liveOrResume(sessionId: string): AgentSession {
    const existing = this.live.get(sessionId);
    if (existing) return existing;
    const record = this.requireRecord(sessionId);
    const persona = this.requirePersona(record.personaId);
    this.ensureCapacity();
    this.setState(sessionId, "starting");
    return this.launch(record, persona);
  }

  private signal(sessionId: string, signal: SessionSignal): void {
    const record = this.d.sessions.get(sessionId);
    if (!record) return;
    const next = nextState(record.state, signal);
    if (next !== record.state) this.setState(sessionId, next);
  }

  private setState(sessionId: string, state: SessionState): void {
    this.d.sessions.updateState(sessionId, state, this.now());
    this.d.bus.emit("session.status", { sessionId, state });
  }

  private ensureCapacity(): void {
    const decision = this.d.capacity.check(this.live.size);
    if (!decision.ok) throw new SessionError("capacity", decision.reason);
  }

  private requirePersona(id: string): Persona {
    const persona = this.d.personas.get(id);
    if (!persona) throw new SessionError("not_found", `No existe la persona "${id}".`);
    return persona;
  }

  private requireRecord(id: string): SessionRecord {
    const record = this.d.sessions.get(id);
    if (!record) throw new SessionError("not_found", `No existe la sesión "${id}".`);
    return record;
  }

  private summary(id: string): SessionSummary {
    return toSummary(this.requireRecord(id));
  }

  get liveCount(): number {
    return this.live.size;
  }
}

function toSummary({ runtimeSessionId: _ignored, ...summary }: SessionRecord): SessionSummary {
  return summary;
}
