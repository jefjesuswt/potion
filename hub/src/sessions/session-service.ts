import { environmentOf } from "../workspace/environment.ts";
import { basename } from "node:path";
import type { Actor, MessageFrom, PotionTopic, SessionSettings, SessionStarter, SessionSummary, SlashCommand, TurnOrigin, TurnSource } from "../protocol/index.ts";
import type { PersonaRepository } from "../personas/persona-repository.ts";
import type { Persona } from "../personas/persona.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { RuntimeRegistry } from "../runtime/runtime-registry.ts";
import type { SessionRecord, SessionRepository } from "../store/session-repository.ts";
import { LiveSession } from "./live-session.ts";
import { LiveSessions } from "./live-sessions.ts";
import { QueueDrainer } from "./queue-drainer.ts";
import type { QueuedStart } from "./session-queue.ts";
import type { RuntimeEventBridge } from "./runtime-event-bridge.ts";
import { SessionAccess } from "./session-access.ts";
import { commandsOf, markedCommand, outboundText } from "./session-commands.ts";
import { SessionError } from "./session-error.ts";
import { checkStartInput } from "./session-start-input.ts";
import type { SessionEventRecorder } from "./session-event-recorder.ts";
import { toSummary } from "./session-queries.ts";
import type { SessionScheduler } from "./session-scheduler.ts";
import type { SessionStatus } from "./session-status.ts";
import { settingsFor, titleFrom, type LaunchSpecBuilder, type ResumeOptions } from "./launch-spec.ts";
import { claimStartAttachments, peekStartAttachments, resolveSendAttachments } from "./session-attachments.ts";
import { fromActor, fromStarter, metas, userMessage } from "./session-user-message.ts";
import type { AttachmentStore, StoredAttachment } from "../attachments/attachment-store.ts";
import { withContextLine } from "../protocol/turn-origin.ts";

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
  /** Adjuntos del compositor (0051 §4): subida, drafts y resolución de ids. */
  attachments: AttachmentStore;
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
 * la capacidad (cola y pausas), en QueueDrainer; y la traducción de eventos del runtime, en RuntimeEventBridge.
 */
export class SessionService {
  private readonly live: LiveSessions;
  private readonly drainer: QueueDrainer;
  /** Fork pendiente cuando una sesión suelta se pausa antes de emitir su id de copia. */
  private readonly pendingFork = new Map<string, ResumeOptions>();
  private readonly access: SessionAccess;
  private readonly newId: () => string;
  private readonly now: () => number;

  constructor(private readonly d: SessionServiceDeps) {
    this.access = new SessionAccess(d.personas, d.sessions);
    this.newId = d.newId ?? (() => crypto.randomUUID());
    this.now = d.now ?? Date.now;
    this.live = new LiveSessions(d.sessions);
    this.drainer = new QueueDrainer({
      live: this.live,
      scheduler: d.scheduler,
      sessions: d.sessions,
      pause: (id) => this.stop(id, { drain: false }),
      startQueued: (record, item) => this.startQueued(record, item),
    });
  }

  /** Si la lanza una sesión (el coordinador), queda como su hija. `resumeId`/`fork` son solo para personas sueltas. */
  start(
    input: { personaId: string; projectDir?: string; title?: string; text?: string; resumeId?: string; fork?: boolean; source?: TurnSource; attachments?: string[]; draftId?: string; nodeId?: string; startedBy?: SessionStarter } & Partial<SessionSettings>,
    actor: Actor = HUMAN,
    origin?: TurnOrigin,
  ): SessionSummary {
    const persona = this.access.persona(input.personaId);
    const projectDir = checkStartInput(input, persona, this.d.chatsDir);
    const admission = this.drainer.admit(persona.runtime);
    if (!admission.ok && !admission.queueable) throw new SessionError("capacity", admission.reason);
    const now = this.now();
    const record: SessionRecord = {
      id: this.newId(),
      personaId: persona.id,
      kind: persona.loose ? "loose" : "persona",
      runtime: persona.runtime,
      projectDir,
      environment: environmentOf(projectDir, this.d.chatsDir),
      title: input.title?.trim() || `${persona.name} · ${titleFrom(input.text) || (input.projectDir ? basename(projectDir) : "chat")}`,
      state: admission.ok ? "starting" : "queued",
      runtimeSessionId: input.resumeId && !input.fork ? input.resumeId : null,
      parentSessionId: actor.kind === "session" ? actor.sessionId : null,
      startedBy: input.startedBy ?? (actor.kind === "session" ? "agent" : "you"),
      ...settingsFor(persona, input),
      createdAt: now,
      updatedAt: now,
    };
    if (input.nodeId) (record as SessionRecord).nodeId = input.nodeId;
    const resume = input.resumeId ? { resumeId: input.resumeId, fork: input.fork } : undefined;
    if (resume?.fork) this.pendingFork.set(record.id, resume);
    // Valida el draft antes de insertar (ids, límites); el traslado va después de insertar.
    peekStartAttachments(this.d, input.draftId, input.attachments);
    this.d.sessions.insert(record, !input.title?.trim());
    // Los adjuntos se mueven al cwd real antes de lanzar el runtime (o de encolar).
    const claimed = claimStartAttachments(this.d, record.id, projectDir, input.draftId, input.attachments);
    const from = fromStarter(record.startedBy, actor);
    if (admission.ok) this.begin(record, persona, input.text, resume, false, origin, input.source, claimed, from);
    else {
      // Tu mensaje se ve ya en el chat aunque la sesión espere hueco; al arrancar se entrega sin volver a registrarlo.
      if (input.text) this.d.recorder.record(record.id, userMessage(input.text, "queue", origin, input.source, metas(claimed), from, markedCommand(record, this.d.runtimes.get(record.runtime!), input.text)));
      this.d.scheduler.enqueue({ sessionId: record.id, runtime: persona.runtime, text: input.text, ...resume, origin, source: input.source, ...(claimed?.length ? { attachments: claimed } : {}) }, record.title, admission.reason);
    }
    return toSummary(this.access.record(record.id));
  }

  /**
   * Cambia modelo, esfuerzo o modo. Se guarda siempre; si la sesión está viva, se aplica en el acto
   * (si el runtime no sabe hacerlo en vivo, se pide detenerla antes). Una sesión detenida lo usa al reanudarse.
   */
  async configure(sessionId: string, patch: Partial<SessionSettings>, actor: Actor = HUMAN): Promise<SessionSummary> {
    const record = this.access.controllable(sessionId, actor);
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
    this.d.status.settings(sessionId, next);
    return toSummary(this.access.record(sessionId));
  }

  /** Si la sesión no está viva (p. ej. tras reiniciar el hub), se reanuda con el runtime. */
  send(sessionId: string, text: string, mode: "steer" | "queue", actor: Actor = HUMAN, origin?: TurnOrigin, source?: TurnSource, attachmentIds?: string[]): void {
    this.deliver(sessionId, text, mode, actor, fromActor(actor), origin, source, attachmentIds);
  }

  /** Comandos de barra de esa sesión: los vivos del SDK si los hay, o los del disco de su runtime. */
  commands(sessionId: string): Promise<SlashCommand[]> {
    return commandsOf(this.access.record(sessionId), this.live.get(sessionId), this.d.runtimes);
  }

  /** Un aviso automático de Potion (gate, veredicto, un hijo que acabó…): se encola y se marca como suyo. */
  notify(sessionId: string, text: string, topic: PotionTopic): void {
    this.deliver(sessionId, text, "queue", HUMAN, { kind: "potion", topic });
  }

  private deliver(sessionId: string, text: string, mode: "steer" | "queue", actor: Actor, from: MessageFrom | undefined, origin?: TurnOrigin, source?: TurnSource, attachmentIds?: string[]): void {
    const record = this.access.controllable(sessionId, actor);
    if (record.state === "queued") {
      throw new SessionError("not_live", "The session is queued; it starts when there's a free slot.");
    }
    const files = resolveSendAttachments(this.d.attachments, sessionId, attachmentIds);
    const live = this.live.get(sessionId);
    const out = outboundText(record, this.d.runtimes.get(record.runtime!), text, origin, source, live?.commands ?? [], Boolean(live));
    const session = live ?? this.liveOrResume(sessionId);
    this.d.recorder.record(sessionId, userMessage(text, mode, origin, source, metas(files), from, out.command));
    session.agent.send(out.text, mode, files);
    this.d.status.signal(sessionId, "message_sent");
  }
  async interrupt(sessionId: string, text?: string, actor: Actor = HUMAN, origin?: TurnOrigin, source?: TurnSource): Promise<void> {
    this.access.controllable(sessionId, actor);
    const session = this.live.get(sessionId);
    if (!session) throw new SessionError("not_live", "The session isn't active.");
    // Sin turno en curso no hay nada que cortar: interrumpir marcaría como "interrupted" el turno siguiente.
    if (this.access.record(sessionId).state !== "idle") {
      // Registrar la espera antes de interrumpir: el turn_end del turno cortado puede llegar enseguida.
      const turnClosed = session.whenTurnEnds(this.d.interruptTurnEndTimeoutMs ?? DEFAULT_INTERRUPT_TURN_END_TIMEOUT_MS);
      this.d.permissions.expireForSession(sessionId);
      await session.agent.interrupt();
      await turnClosed;
    }
    if (text) {
      this.d.recorder.record(sessionId, userMessage(text, "interrupt", origin, source, undefined, fromActor(actor)));
      // Al cerrarse el turno pudo pausarse para dejar sitio a la cola: entonces se reanuda.
      this.liveOrResume(sessionId).agent.send(withContextLine(text, origin, source), "steer");
      this.d.status.signal(sessionId, "message_sent");
    }
  }

  stop(sessionId: string, opts: { drain?: boolean; actor?: Actor } = {}): void {
    this.access.controllable(sessionId, opts.actor ?? HUMAN);
    this.d.scheduler.remove(sessionId);
    const session = this.live.get(sessionId);
    this.live.delete(sessionId);
    this.d.permissions.expireForSession(sessionId);
    session?.stop();
    this.d.status.signal(sessionId, "stopped");
    if (session && opts.drain !== false) this.drainer.drain();
  }

  /** Apagado del hub: primero se vacía la cola (sin arrancar nada) y luego se detienen las vivas. */
  stopAll(): void {
    for (const queued of this.d.scheduler.close()) this.d.status.signal(queued.sessionId, "stopped");
    for (const id of this.live.ids()) this.stop(id, { drain: false });
  }

  get liveCount(): number {
    return this.live.size;
  }

  isLive(sessionId: string): boolean {
    return this.live.has(sessionId);
  }

  // ---- internos ----

  private begin(record: SessionRecord, persona: Persona, text?: string, resume?: ResumeOptions, alreadyRecorded = false, origin?: TurnOrigin, source?: TurnSource, attachments?: StoredAttachment[], from?: MessageFrom): void {
    const session = this.launch(record, persona, resume);
    if (!text) return this.d.status.signal(record.id, "ready");
    if (!alreadyRecorded) return this.deliver(record.id, text, "steer", HUMAN, from, origin, source, attachments?.map((a) => a.id));
    const out = outboundText(record, this.d.runtimes.get(record.runtime!), text, origin, source, session.commands, true);
    if (attachments?.length) session.agent.send(out.text, "steer", attachments);
    else session.agent.send(out.text, "steer");
    this.d.status.signal(record.id, "message_sent");
  }

  private startQueued(record: SessionRecord, next: QueuedStart): void {
    try {
      const persona = this.access.persona(record.personaId);
      this.d.status.signal(record.id, "dequeued");
      const resume = next.resumeId ? { resumeId: next.resumeId, fork: next.fork } : undefined;
      this.begin({ ...record, state: "starting" }, persona, next.text, resume, true, next.origin, next.source, next.attachments);
    } catch (err) {
      this.failToStart(record.id, "No pude arrancar la sesión encolada", err);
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
          this.drainer.drain();
        },
        onExit: (error) => this.onProcessExit(record.id, error),
        onCommands: (commands) => this.live.get(record.id)?.setCommands(commands),
      }),
    );
    const session = new LiveSession(agent, persona.runtime);
    this.live.set(record.id, session);
    return session;
  }

  private liveOrResume(sessionId: string): LiveSession {
    const existing = this.live.get(sessionId);
    if (existing) return existing;
    const record = this.access.record(sessionId);
    const persona = this.access.persona(record.personaId);
    this.drainer.requireSlot(persona.runtime);
    this.d.status.signal(sessionId, "resumed");
    const pending = record.runtimeSessionId ? (this.pendingFork.delete(sessionId), undefined) : this.pendingFork.get(sessionId);
    try {
      return this.launch(record, persona, pending);
    } catch (err) {
      this.failToStart(sessionId, "No pude reanudar la sesión", err);
      throw new SessionError("not_live", `Couldn't resume the session: ${(err as Error).message}`);
    }
  }

  /** El proceso terminó solo (o se cayó). Si la detuvimos nosotros, ya no está en `live` y no se hace nada. */
  private onProcessExit(sessionId: string, error?: string): void {
    if (!this.live.delete(sessionId)) return;
    this.markEnded(sessionId, error);
    this.drainer.drain();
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
}
