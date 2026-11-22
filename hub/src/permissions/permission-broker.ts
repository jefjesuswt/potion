import type { PermissionRequest } from "../protocol/index.ts";
import type { HubBus } from "../hub-events.ts";
import type { PermissionAnswer, PermissionAsk } from "../runtime/agent-runtime.ts";
import type { PermissionRepository } from "../store/permission-repository.ts";
import { summarizeToolInput } from "../shared/tool-summary.ts";

type Pending = { request: PermissionRequest; resolve: (a: PermissionAnswer) => void };

export type RespondInput = { requestId: string; decision: "allow" | "deny"; message?: string; remember?: boolean };

/**
 * Fuente de verdad de los permisos pendientes (docs/decisions/0001, decisión 2).
 * Cada petición queda abierta hasta que alguien responde; nunca se aprueba sola.
 */
export class PermissionBroker {
  private readonly pending = new Map<string, Pending>();

  constructor(
    private readonly repo: PermissionRepository,
    private readonly bus: HubBus,
    private readonly now: () => number = Date.now,
  ) {}

  request(sessionId: string, personaId: string, ask: PermissionAsk, signal: AbortSignal): Promise<PermissionAnswer> {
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
      defaultToNo: ask.defaultToNo,
      canRemember: ask.canRemember,
      createdAt: this.now(),
    };
    this.repo.insert(request);
    return new Promise((resolve) => {
      this.pending.set(request.requestId, { request, resolve });
      signal.addEventListener("abort", () => this.expire(request.requestId), { once: true });
      this.bus.emit("permission.requested", request);
    });
  }

  /** Devuelve false si la petición ya no está pendiente (respuesta duplicada o tardía). */
  respond(input: RespondInput): boolean {
    const p = this.pending.get(input.requestId);
    if (!p) return false;
    this.pending.delete(input.requestId);
    this.repo.resolve(input.requestId, input.decision, this.now());
    p.resolve(
      input.decision === "allow"
        ? { behavior: "allow", remember: input.remember && p.request.canRemember }
        : { behavior: "deny", message: input.message?.trim() || "El usuario denegó el permiso." },
    );
    this.bus.emit("permission.resolved", { requestId: input.requestId, decision: input.decision });
    return true;
  }

  list(): PermissionRequest[] {
    return [...this.pending.values()].map((p) => p.request);
  }

  sessionOf(requestId: string): string | undefined {
    return this.pending.get(requestId)?.request.sessionId;
  }

  /** Al detener una sesión, sus permisos pendientes caducan. */
  expireForSession(sessionId: string): void {
    for (const [id, p] of this.pending) if (p.request.sessionId === sessionId) this.expire(id);
  }

  private expire(requestId: string): void {
    const p = this.pending.get(requestId);
    if (!p) return;
    this.pending.delete(requestId);
    this.repo.resolve(requestId, "expired", this.now());
    p.resolve({ behavior: "deny", message: "La petición de permiso caducó." });
    this.bus.emit("permission.resolved", { requestId, decision: "expired" });
  }
}
