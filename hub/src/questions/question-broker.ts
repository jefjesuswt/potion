import type { HubBus } from "../hub-events.ts";
import type { QuestionAnswers, QuestionDraft, QuestionSet, QuestionSetStatus } from "../protocol/index.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { QuestionRepository } from "../store/question-repository.ts";
import { answersMessage, normalizeAnswers } from "./question-answers.ts";

type Waiter = { resolve: (answers: QuestionAnswers | null) => void; detach: () => void };

export type QuestionBrokerDeps = {
  repo: QuestionRepository;
  bus: HubBus;
  /** La sesión espera al usuario (`waiting_permission`) o deja de esperarlo. */
  waiting(sessionId: string, waiting: boolean): void;
  /** Respuesta a un set que nadie espera ya (clarify tras reiniciar el hub): le llega a la sesión como mensaje. */
  deliver(sessionId: string, text: string): void;
  newId?: () => string;
  now?: () => number;
};

/**
 * Fuente de verdad de las preguntas del agente (docs/decisions/0041). Cada set queda pendiente hasta que
 * el usuario responde; un `ask` caduca si su sesión termina, un `clarify` sobrevive y se entrega después.
 */
export class QuestionBroker {
  private readonly waiters = new Map<string, Waiter>();
  private readonly newId: () => string;
  private readonly now: () => number;

  constructor(private readonly d: QuestionBrokerDeps) {
    this.newId = d.newId ?? (() => crypto.randomUUID());
    this.now = d.now ?? Date.now;
  }

  /** Al arrancar: los `ask` pendientes eran de procesos que ya no existen. Y al terminar una sesión, igual. */
  start(): () => void {
    for (const s of this.d.repo.list({ status: "pending" })) if (s.source === "ask") this.finish(s, "expired", null);
    return this.d.bus.on("session.status", ({ sessionId, state }) => {
      if (state === "stopped" || state === "error") this.sessionEnded(sessionId);
    });
  }

  /** Abre un set y espera la respuesta. null: caducó o se canceló. */
  ask(sessionId: string, personaId: string, draft: QuestionDraft, signal?: AbortSignal): Promise<QuestionAnswers | null> {
    const set: QuestionSet = { ...draft, id: this.newId(), sessionId, personaId, status: "pending", answers: null, createdAt: this.now(), resolvedAt: null };
    this.d.repo.save(set);
    return new Promise((resolve) => {
      const onAbort = () => this.abandon(set.id);
      const detach = () => signal?.removeEventListener("abort", onAbort);
      this.waiters.set(set.id, { resolve, detach });
      this.d.bus.emit("questions.changed", set);
      this.d.waiting(sessionId, true);
      if (signal?.aborted) return this.abandon(set.id);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }

  answer(setId: string, answers: QuestionAnswers): QuestionSet {
    const set = this.d.repo.get(setId);
    if (!set) throw new DomainError("not_found", `Question set "${setId}" not found.`);
    if (set.status !== "pending") throw new DomainError("not_pending", "Those questions are no longer pending.");
    const normalized = normalizeAnswers(set, answers);
    const waiter = this.waiters.get(setId);
    const done = this.finish(set, "answered", normalized);
    if (!waiter) this.d.deliver(set.sessionId, answersMessage(done));
    return done;
  }

  list(filter: { sessionId?: string; status?: QuestionSetStatus } = {}): QuestionSet[] {
    return this.d.repo.list(filter);
  }

  /** Hay un set con alguien esperándolo en esa sesión. */
  hasPendingFor(sessionId: string): boolean {
    for (const id of this.waiters.keys()) if (this.d.repo.get(id)?.sessionId === sessionId) return true;
    return false;
  }

  private sessionEnded(sessionId: string): void {
    for (const s of this.d.repo.list({ sessionId, status: "pending" })) this.abandon(s.id);
  }

  /** Nadie espera ya: un `ask` caduca; un `clarify` sigue pendiente y se entregará como mensaje. */
  private abandon(setId: string): void {
    const set = this.d.repo.get(setId);
    if (!set || set.status !== "pending") return;
    if (set.source === "ask") return void this.finish(set, "expired", null);
    this.release(set, null);
  }

  private finish(set: QuestionSet, status: "answered" | "expired", answers: QuestionAnswers | null): QuestionSet {
    const done: QuestionSet = { ...set, status, answers, resolvedAt: this.now() };
    this.d.repo.save(done);
    this.d.bus.emit("questions.changed", done);
    this.release(set, answers);
    return done;
  }

  private release(set: QuestionSet, answers: QuestionAnswers | null): void {
    const waiter = this.waiters.get(set.id);
    if (!waiter) return;
    this.waiters.delete(set.id);
    waiter.detach();
    waiter.resolve(answers);
    if (!this.hasPendingFor(set.sessionId)) this.d.waiting(set.sessionId, false);
  }
}
