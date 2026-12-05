import type { PermissionRequest } from "../protocol/index.ts";
import type { HubBus } from "../hub-events.ts";
import type { PermissionAnswer, PermissionAsk } from "../runtime/agent-runtime.ts";
import type { PermissionRepository } from "../store/permission-repository.ts";
import { summarizeToolInput } from "../shared/tool-summary.ts";

type Pending = { request: PermissionRequest; resolve: (a: PermissionAnswer) => void; detach: () => void };

/** Decide sola una petición (p. ej. una rutina sin nadie delante), o null para preguntar a la persona. */
export type AutoAnswer = (sessionId: string, ask: PermissionAsk) => PermissionAnswer | null;

export type RespondInput = { requestId: string; decision: "allow" | "deny"; message?: string; remember?: boolean };

/**
 * Fuente de verdad de los permisos pendientes (docs/decisions/0001, decisión 2).
 * Cada petición queda abierta hasta que alguien responde; nunca se aprueba sola.
 */
export class PermissionBroker {
  private readonly pending = new Map<string, Pending>();
  private autoAnswer: AutoAnswer | null = null;

  constructor(
    private readonly repo: PermissionRepository,
    private readonly bus: HubBus,
    private readonly now: () => number = Date.now,
    /** Qué se perdería si se permite (blast radius); undefined si nada. */
    private readonly impactOf: (sessionId: string, ask: PermissionAsk) => string | undefined = () => undefined,
  ) {}

  /** Solo para sesiones cuyo dueño fijó de antemano qué se permite (las rutinas). Nunca aprueba por su cuenta. */
  setAutoAnswer(fn: AutoAnswer | null): void {
    this.autoAnswer = fn;
  }

  request(sessionId: string, personaId: string, ask: PermissionAsk, signal: AbortSignal): Promise<PermissionAnswer> {
    const impact = this.impactOf(sessionId, ask);
    const request: PermissionRequest = {
      requestId: ask.requestId,
      sessionId,
      personaId,
      toolName: ask.toolName,
      displayName: ask.displayName,
      description: ask.description,
      inputSummary: summarizeToolInput(ask.toolName, ask.input),
      blockedPath: ask.blockedPath,
      decisionReason: ask.decisionReason,
      // Si se pierde trabajo, la tarjeta abre en «Deny».
      defaultToNo: impact ? true : ask.defaultToNo,
      canRemember: ask.canRemember,
      ...(impact ? { impact } : {}),
      createdAt: this.now(),
    };
    this.repo.insert(request);
    const auto = this.autoAnswer?.(sessionId, ask) ?? null;
    if (auto) {
      // Queda registrada como resuelta, igual que si hubieras respondido tú.
      this.repo.resolve(request.requestId, auto.behavior === "allow" ? "allow" : "deny", this.now());
      return Promise.resolve(auto);
    }
    return new Promise((resolve) => {
      const onAbort = () => this.expire(request.requestId);
      const detach = () => signal.removeEventListener("abort", onAbort);
      this.pending.set(request.requestId, { request, resolve, detach });
      // Si la señal ya venía abortada, el evento "abort" no se dispararía nunca.
      if (signal.aborted) return this.expire(request.requestId);
      signal.addEventListener("abort", onAbort, { once: true });
      this.bus.emit("permission.requested", request);
    });
  }

  /** Devuelve false si la petición ya no está pendiente (respuesta duplicada o tardía). */
  respond(input: RespondInput): boolean {
    const p = this.pending.get(input.requestId);
    if (!p) return false;
    this.pending.delete(input.requestId);
    p.detach();
    this.repo.resolve(input.requestId, input.decision, this.now());
    p.resolve(
      input.decision === "allow"
        ? { behavior: "allow", remember: input.remember && p.request.canRemember }
        : { behavior: "deny", message: input.message?.trim() || "The user denied the permission." },
    );
    this.bus.emit("permission.resolved", { requestId: input.requestId, decision: input.decision });
    return true;
  }

  list(): PermissionRequest[] {
    return [...this.pending.values()].map((p) => p.request);
  }

  hasPendingFor(sessionId: string): boolean {
    for (const p of this.pending.values()) if (p.request.sessionId === sessionId) return true;
    return false;
  }

  /** Al detener una sesión, sus permisos pendientes caducan. */
  expireForSession(sessionId: string): void {
    for (const [id, p] of this.pending) if (p.request.sessionId === sessionId) this.expire(id);
  }

  private expire(requestId: string): void {
    const p = this.pending.get(requestId);
    if (!p) return;
    this.pending.delete(requestId);
    p.detach();
    this.repo.resolve(requestId, "expired", this.now());
    p.resolve({ behavior: "deny", message: "The permission request expired." });
    this.bus.emit("permission.resolved", { requestId, decision: "expired" });
  }
}
