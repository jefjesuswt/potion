import type { HubBus } from "../hub-events.ts";
import { LOOSE_RUNTIME_NAMES, looseRuntimeOf } from "../personas/loose-personas.ts";
import { HubMessages, PermissionRequest, QuestionSet, type QuestionSetStatus } from "../protocol/index.ts";

type RemotePermEntry = { nodeId: string; request: PermissionRequest };
type RemoteQuestionEntry = { nodeId: string; set: QuestionSet };

/**
 * Permisos y preguntas pendientes originados en nodos (docs/decisions/0046, fase 2).
 * Se mezclan con los locales en `permissions.list`, `questions.list` y en el replay de `hello`,
 * y permiten encaminar `permission.respond` y `questions.answer` al nodo correspondiente.
 */
export class RemotePermissions {
  private readonly permissions = new Map<string, RemotePermEntry>();
  private readonly questions = new Map<string, RemoteQuestionEntry>();

  constructor(
    private readonly bus: HubBus,
    private readonly personaName?: (personaId: string) => string | undefined,
  ) {}

  onPermissionRequested(nodeId: string, nodeName: string, payload: unknown): void {
    const parsed = PermissionRequest.safeParse(payload);
    if (!parsed.success) return;
    const req = parsed.data;
    const prev = this.permissions.get(req.requestId);
    if (prev && prev.nodeId !== nodeId) return;
    const enriched: PermissionRequest = {
      ...req,
      description: formatRemotePermissionDescription(req, nodeName, this.personaName),
    };
    this.permissions.set(enriched.requestId, { nodeId, request: enriched });
    this.bus.emit("permission.requested", enriched);
  }

  onPermissionResolved(nodeId: string, payload: unknown): void {
    const parsed = HubMessages["permission.resolved"].safeParse(payload);
    if (!parsed.success) return;
    const entry = this.permissions.get(parsed.data.requestId);
    if (!entry || entry.nodeId !== nodeId) return;
    this.permissions.delete(parsed.data.requestId);
    this.bus.emit("permission.resolved", parsed.data);
  }

  onQuestionsChanged(nodeId: string, payload: unknown): void {
    const parsed = QuestionSet.safeParse(payload);
    if (!parsed.success) return;
    const set = parsed.data;
    const prev = this.questions.get(set.id);
    if (prev && prev.nodeId !== nodeId) return;
    this.questions.set(set.id, { nodeId, set });
    this.bus.emit("questions.changed", set);
  }

  recordQuestion(nodeId: string, set: QuestionSet): void {
    this.questions.set(set.id, { nodeId, set });
  }

  nodeForPermission(requestId: string): string | undefined {
    return this.permissions.get(requestId)?.nodeId;
  }

  nodeForQuestion(setId: string): string | undefined {
    return this.questions.get(setId)?.nodeId;
  }

  list(): PermissionRequest[] {
    return [...this.permissions.values()].map((e) => e.request);
  }

  listQuestions(filter: { sessionId?: string; status?: QuestionSetStatus } = {}): QuestionSet[] {
    const out: QuestionSet[] = [];
    for (const { set } of this.questions.values()) {
      if (filter.sessionId && set.sessionId !== filter.sessionId) continue;
      if (filter.status && set.status !== filter.status) continue;
      out.push(set);
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Limpia permisos y preguntas pendientes de un nodo eliminado. */
  clearForNode(nodeId: string): void {
    for (const [id, entry] of [...this.permissions.entries()]) {
      if (entry.nodeId !== nodeId) continue;
      this.permissions.delete(id);
      this.bus.emit("permission.resolved", { requestId: id, decision: "expired" });
    }
    for (const [id, entry] of [...this.questions.entries()]) {
      if (entry.nodeId !== nodeId) continue;
      this.questions.delete(id);
    }
  }
}

/** Incluye la máquina en `description` (estado 9: «Claude Code on laptop wants to run …»). */
export function formatRemotePermissionDescription(
  req: PermissionRequest,
  nodeName: string,
  personaName?: (personaId: string) => string | undefined,
): string {
  const rt = looseRuntimeOf(req.personaId);
  const who = rt ? LOOSE_RUNTIME_NAMES[rt] : (personaName?.(req.personaId) ?? req.personaId);
  const what = req.description?.trim() || req.inputSummary || req.displayName || req.toolName;
  return `${who} on ${nodeName} wants to run ${what}`;
}

type PermissionList = { list(): PermissionRequest[] };

/** Los permisos pendientes de este hub y, si es principal, los de sus nodos: lo que ve un cliente al conectarse. */
export function withRemotePermissions(local: PermissionList, remote?: PermissionList): PermissionList {
  return remote ? { list: () => [...local.list(), ...remote.list()] } : local;
}
