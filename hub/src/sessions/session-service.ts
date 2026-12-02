import { basename } from "node:path";
import { existsSync, mkdirSync, statSync } from "node:fs";
import type { Actor, SessionSettings, SessionSummary } from "../protocol/index.ts";
import type { PersonaRepository } from "../personas/persona-repository.ts";
import type { Persona } from "../personas/persona.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { RuntimeRegistry } from "../runtime/runtime-registry.ts";
import type { SessionRecord, SessionRepository } from "../store/session-repository.ts";
import { LiveSession } from "./live-session.ts";
import type { RuntimeEventBridge } from "./runtime-event-bridge.ts";
import { SessionError } from "./session-error.ts";
import type { SessionEventRecorder } from "./session-event-recorder.ts";
import { toSummary } from "./session-queries.ts";
import type { Admission, SessionScheduler } from "./session-scheduler.ts";
import type { SessionStatus } from "./session-status.ts";
import { settingsFor, titleFrom, type LaunchSpecBuilder, type ResumeOptions } from "./launch-spec.ts";

export { SessionError } from "./session-error.ts";
export { settingsFor, titleFrom } from "./launch-spec.ts";

const DEFAULT_INTERRUPT_TURN_END_TIMEOUT_MS = 5_000;
const HUMAN: Actor = { kind: "human" };

export type SessionServiceDeps = {
  sessions: SessionRepository;
  personas: PersonaRepository;
  runtimes: RuntimeRegistry;
  permissions: PermissionBroker;
  recorder: SessionEventRecorder;
  status: SessionStatus;
  scheduler: SessionScheduler;
  bridge: RuntimeEventBridge;
  specs: LaunchSpecBuilder;
  /** Carpeta de las sesiones sin entorno (solo chatear). Persiste entre reinicios. */
  chatsDir: string;
  newId?: () => string;
  now?: () => number;
  /** Cuánto espera interrupt() al turn_end del turno cortado antes de seguir. */
  interruptTurnEndTimeoutMs?: number;
};

/**
 * Casos de uso que cambian sesiones: arrancar, enviar, interrumpir y detener.
 * Las lecturas viven en SessionQueries; el estado, en SessionStatus; la admisión, en SessionScheduler;
 * y la traducción de eventos del runtime, en RuntimeEventBridge.
 */
export class SessionService {
  private readonly live = new Map<string, LiveSession>();
  /** Fork pendiente cuando una sesión suelta se pausa antes de emitir su id de copia. */
  private readonly pendingFork = new Map<string, ResumeOptions>();
  private readonly newId: () => string;
  private readonly now: () => number;

  constructor(private readonly d: SessionServiceDeps) {
    this.newId = d.newId ?? (() => crypto.randomUUID());
    this.now = d.now ?? Date.now;
  }

  /** Si la lanza una sesión (el coordinador), queda como su hija. `resumeId`/`fork` son solo para personas sueltas. */
  start(
    input: { personaId: string; projectDir?: string; title?: string; text?: string; resumeId?: string; fork?: boolean } & Partial<SessionSettings>,
    actor: Actor = HUMAN,
  ): SessionSummary {
    const persona = this.requirePersona(input.personaId);
    if ((input.resumeId || input.fork) && !persona.loose) {
      throw new SessionError("invalid", "resumeId and fork are only supported for loose sessions.");
    }
    if (input.fork && !input.resumeId) throw new SessionError("invalid", "fork requires resumeId.");
    const projectDir = input.projectDir ?? this.chatsDir();
    if (!existsSync(projectDir) || !statSync(projectDir).isDirectory()) {
      throw new SessionError("invalid", `Project folder not found: ${projectDir}`);
    }
    const admission = this.admitPausingIdle(persona);
    if (!admission.ok && !admission.queueable) throw new SessionError("capacity", admission.reason);
    const now = this.now();
    const record: SessionRecord = {
      id: this.newId(),
      personaId: persona.id,
      kind: persona.loose ? "loose" : "persona",
      runtime: persona.runtime,
      projectDir,
      title: input.title?.trim() || `${persona.name} · ${titleFrom(input.text) || (input.projectDir ? basename(projectDir) : "chat")}`,
      state: admission.ok ? "starting" : "queued",
      runtimeSessionId: input.resumeId && !input.fork ? input.resumeId : null,
      parentSessionId: actor.kind === "session" ? actor.sessionId : null,
      ...settingsFor(persona, input),
      createdAt: now,
      updatedAt: now,
    };
    const resume = input.resumeId ? { resumeId: input.resumeId, fork: input.fork } : undefined;
    if (resume?.fork) this.pendingFork.set(record.id, resume);
    this.d.sessions.insert(record, !input.title?.trim());
    if (admission.ok) this.begin(record, persona, input.text, resume);
    else {
      // Tu mensaje se ve ya en el chat aunque la sesión espere hueco; al arrancar se entrega sin volver a registrarlo.
      if (input.text) this.d.recorder.record(record.id, { kind: "user_message", text: input.text, mode: "queue" });
      this.d.scheduler.enqueue({ sessionId: record.id, runtime: persona.runtime, text: input.text, ...resume }, record.title, admission.reason);
    }
    return toSummary(this.requireRecord(record.id));
  }

  private chatsDir(): string {
    mkdirSync(this.d.chatsDir, { recursive: true });
    return this.d.chatsDir;
  }

  /**
   * Cambia modelo, esfuerzo o modo. Se guarda siempre; si la sesión está viva, se aplica en el acto
   * (si el runtime no sabe hacerlo en vivo, se pide detenerla antes). Una sesión detenida lo usa al reanudarse.
   */
  async configure(sessionId: string, patch: Partial<SessionSettings>, actor: Actor = HUMAN): Promise<SessionSummary> {
    const record = this.requireControllable(sessionId, actor);
    const next: SessionSettings = {
      model: patch.model ?? record.model,
      effort: patch.effort !== undefined ? patch.effort : record.effort,
      permissionMode: patch.permissionMode ?? record.permissionMode,
    };
    const live = this.live.get(sessionId);
    if (live) {
      if (!live.agent.configure) {
        throw new SessionError("invalid", "This runtime can't change model or mode in a live session: stop it and try again.");
      }
      await live.agent.configure(next);
    }
    this.d.sessions.updateSettings(sessionId, next, this.now());
    return toSummary(this.requireRecord(sessionId));
  }

  /** Si la sesión no está viva (p. ej. tras reiniciar el hub), se reanuda con el runtime. */
  send(sessionId: string, text: string, mode: "steer" | "queue", actor: Actor = HUMAN): void {
    const record = this.requireControllable(sessionId, actor);
    if (record.state === "queued") {
      throw new SessionError("not_live", "The session is queued; it starts when there's a free slot.");
    }
    const session = this.liveOrResume(sessionId);
    this.d.recorder.record(sessionId, { kind: "user_message", text, mode });
    session.agent.send(text, mode);
    this.d.status.signal(sessionId, "message_sent");
  }

  async interrupt(sessionId: string, text?: string, actor: Actor = HUMAN): Promise<void> {
    this.requireControllable(sessionId, actor);
    const session = this.live.get(sessionId);
    if (!session) throw new SessionError("not_live", "The session isn't active.");
    // Sin turno en curso no hay nada que cortar: interrumpir marcaría como "interrupted" el turno siguiente.
    if (this.requireRecord(sessionId).state !== "idle") {
      // Registrar la espera antes de interrumpir: el turn_end del turno cortado puede llegar enseguida.
      const turnClosed = session.whenTurnEnds(this.d.interruptTurnEndTimeoutMs ?? DEFAULT_INTERRUPT_TURN_END_TIMEOUT_MS);
      this.d.permissions.expireForSession(sessionId);
      await session.agent.interrupt();
      await turnClosed;
    }
    if (text) {
      this.d.recorder.record(sessionId, { kind: "user_message", text, mode: "interrupt" });
      // Al cerrarse el turno pudo pausarse para dejar sitio a la cola: entonces se reanuda.
      this.liveOrResume(sessionId).agent.send(text, "steer");
      this.d.status.signal(sessionId, "message_sent");
    }
  }

  stop(sessionId: string, opts: { drain?: boolean; actor?: Actor } = {}): void {
    this.requireControllable(sessionId, opts.actor ?? HUMAN);
    this.d.scheduler.remove(sessionId);
    const session = this.live.get(sessionId);
    this.live.delete(sessionId);
    this.d.permissions.expireForSession(sessionId);
    session?.stop();
    this.d.status.signal(sessionId, "stopped");
    if (session && opts.drain !== false) this.drainQueue();
  }

  /** Apagado del hub: primero se vacía la cola (sin arrancar nada) y luego se detienen las vivas. */
  stopAll(): void {
    for (const queued of this.d.scheduler.close()) this.d.status.signal(queued.sessionId, "stopped");
    for (const id of [...this.live.keys()]) this.stop(id, { drain: false });
  }

  get liveCount(): number {
    return this.live.size;
  }

  /** Sesiones vivas del runtime indicado: cada runtime compite solo contra su propio límite. */
  private liveCountFor(runtime: string): number {
    let n = 0;
    for (const s of this.live.values()) if (s.runtime === runtime) n++;
    return n;
  }

  isLive(sessionId: string): boolean {
    return this.live.has(sessionId);
  }

  // ---- internos ----

  private begin(record: SessionRecord, persona: Persona, text?: string, resume?: ResumeOptions, alreadyRecorded = false): void {
    const session = this.launch(record, persona, resume);
    if (!text) return this.d.status.signal(record.id, "ready");
    if (!alreadyRecorded) return this.send(record.id, text, "steer");
    session.agent.send(text, "steer");
    this.d.status.signal(record.id, "message_sent");
  }

  /**
   * Arranca sesiones encoladas mientras haya hueco en su runtime; si algún runtime espera y no tiene hueco,
   * pausa una sesión idle de ese mismo runtime para liberarlo. Una que falla no detiene a las demás.
   */
  private drainQueue(): void {
    for (;;) {
      const next = this.d.scheduler.next((r) => this.liveCountFor(r));
      if (!next) {
        const paused = this.d.scheduler.waitingRuntimes().some((r) => this.pauseOldestIdle(r));
        if (paused) continue;
        return;
      }
      const record = this.d.sessions.get(next.sessionId);
      if (!record || record.state !== "queued") continue;
      try {
        const persona = this.requirePersona(record.personaId);
        this.d.status.signal(record.id, "dequeued");
        const resume = next.resumeId ? { resumeId: next.resumeId, fork: next.fork } : undefined;
        this.begin({ ...record, state: "starting" }, persona, next.text, resume, true);
      } catch (err) {
        this.failToStart(record.id, "No pude arrancar la sesión encolada", err);
      }
    }
  }

  private launch(record: SessionRecord, persona: Persona, resume?: ResumeOptions): LiveSession {
    const runtime = this.d.runtimes.get(persona.runtime);
    const agent = runtime.start(
      this.d.specs.build(record, persona, runtime.capabilities, resume),
      this.d.bridge.callbacks(record.id, persona.id, {
        onTurnEnd: () => {
          this.live.get(record.id)?.turnEnded();
          // La sesión acaba de quedar en reposo: si alguien de su runtime espera en cola, puede ser su hueco.
          this.drainQueue();
        },
        onExit: (error) => this.onProcessExit(record.id, error),
      }),
    );
    const session = new LiveSession(agent, persona.runtime);
    this.live.set(record.id, session);
    return session;
  }

  private liveOrResume(sessionId: string): LiveSession {
    const existing = this.live.get(sessionId);
    if (existing) return existing;
    const record = this.requireRecord(sessionId);
    const persona = this.requirePersona(record.personaId);
    if (!this.admitPausingIdle(persona).ok) this.d.scheduler.requireSlot(this.liveCountFor(persona.runtime), persona.runtime);
    this.d.status.signal(sessionId, "resumed");
    const pending = record.runtimeSessionId ? (this.pendingFork.delete(sessionId), undefined) : this.pendingFork.get(sessionId);
    try {
      return this.launch(record, persona, pending);
    } catch (err) {
      this.failToStart(sessionId, "No pude reanudar la sesión", err);
      throw new SessionError("not_live", `Couldn't resume the session: ${(err as Error).message}`);
    }
  }

  /** Admite a la persona en el límite de su runtime; sin hueco, pausa sesiones en reposo de ese runtime (o cualquiera si falta RAM). */
  private admitPausingIdle(persona: Persona): Admission {
    const check = () => this.d.scheduler.admit(this.liveCountFor(persona.runtime), persona.runtime, this.live.size);
    let admission = check();
    while (!admission.ok && admission.kind !== "closed") {
      const targetRuntime = admission.kind === "limit" ? persona.runtime : undefined;
      if (!this.pauseOldestIdle(targetRuntime)) break;
      admission = check();
    }
    return admission;
  }

  /**
   * Una sesión en reposo (idle) ocupa hueco en su runtime sin gastar cuota. Para dejar sitio se detiene la
   * que lleva más tiempo quieta de ese runtime (o de cualquiera si [runtime] es undefined por falta de RAM);
   * conserva su conversación y se reanuda al escribirle (liveOrResume).
   * shortcut: se pausa al instante, sin margen; añadir margen mínimo si el coordinador y sus workers se pausan demasiado entre sí.
   */
  private pauseOldestIdle(runtime?: string): boolean {
    let oldest: SessionRecord | undefined;
    for (const [id, session] of this.live) {
      if (runtime !== undefined && session.runtime !== runtime) continue;
      const record = this.d.sessions.get(id);
      if (record?.state === "idle" && (!oldest || record.updatedAt < oldest.updatedAt)) oldest = record;
    }
    if (!oldest) return false;
    this.stop(oldest.id, { drain: false });
    this.d.scheduler.paused(oldest.title);
    return true;
  }

  /** El proceso terminó solo (o se cayó). Si la detuvimos nosotros, ya no está en `live` y no se hace nada. */
  private onProcessExit(sessionId: string, error?: string): void {
    if (!this.live.delete(sessionId)) return;
    this.markEnded(sessionId, error);
    this.drainQueue();
  }

  /** Una sesión no pudo arrancar (desde la cola o al reanudar): termina en error con su motivo. */
  private failToStart(sessionId: string, what: string, err: unknown): void {
    this.live.get(sessionId)?.stop();
    this.live.delete(sessionId);
    this.markEnded(sessionId, `${what}: ${(err as Error).message}`);
  }

  /** Limpieza común al terminar una sesión: permisos caducados, error registrado y estado final. */
  private markEnded(sessionId: string, error?: string): void {
    this.d.permissions.expireForSession(sessionId);
    if (error) this.d.recorder.record(sessionId, { kind: "runtime_error", message: error });
    this.d.status.signal(sessionId, error ? "failed" : "stopped");
  }

  private requirePersona(id: string): Persona {
    const persona = this.d.personas.get(id);
    if (!persona) throw new SessionError("not_found", `Persona "${id}" not found.`);
    return persona;
  }

  /**
   * Tú puedes controlar cualquier sesión. Una sesión (el coordinador) solo controla a sus hijas:
   * así un agente nunca puede dirigir tus sesiones ni las de otro coordinador.
   */
  private requireControllable(sessionId: string, actor: Actor): SessionRecord {
    const record = this.requireRecord(sessionId);
    if (actor.kind === "session" && record.parentSessionId !== actor.sessionId) {
      throw new SessionError("forbidden", "A session can only control the sessions it started.");
    }
    return record;
  }

  private requireRecord(id: string): SessionRecord {
    const record = this.d.sessions.get(id);
    if (!record) throw new SessionError("not_found", `Session "${id}" not found.`);
    return record;
  }
}
