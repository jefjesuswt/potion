import type { CommandContext, Router } from "../api/router.ts";
import type { HubBus } from "../hub-events.ts";
import {
  ClientMessages,
  ClientResponses,
  type ClientMessageType,
  type LooseRuntimeInfo,
  type LooseSession,
  type PermissionRequest,
  type QuestionSet,
  type SessionSummary,
} from "../protocol/index.ts";
import { DomainError } from "../shared/domain-error.ts";
import { formatIssues } from "../shared/format-issues.ts";
import type { SessionRepository } from "../store/session-repository.ts";
import type { NodeChannel } from "./node-channel.ts";
import type { RemotePermissions } from "./remote-permissions.ts";
import type { RemoteSessionMirror } from "./remote-session-mirror.ts";

const DEFAULT_FANOUT_TIMEOUT_MS = 10_000;

/** Peticiones que se reenvían a un nodo si el payload lleva `nodeId`. */
const NODE_ID_FORWARDED: ReadonlySet<ClientMessageType> = new Set([
  "loose.history",
  "loose.continue",
  "session.start",
  "fs.list",
  "fs.files",
  "fs.health",
  "runtime.commands",
]);

/** Peticiones de una sesión: se reenvían si el registro espejo tiene `nodeId`. (`session.history` nunca se reenvía). */
const SESSION_FORWARDED: ReadonlySet<ClientMessageType> = new Set([
  "session.send",
  "session.interrupt",
  "session.stop",
  "session.configure",
  "session.changes",
  "session.diff",
  "session.connectors",
  "session.crew",
]);

export type NodeForwarderDeps = {
  inner: Pick<Router, "dispatch">;
  channel: NodeChannel;
  sessions: Pick<SessionRepository, "get">;
  mirror: RemoteSessionMirror;
  remotePermissions: RemotePermissions;
  bus: HubBus;
  /** Plazo por nodo al juntar `loose.list` y `loose.runtimes` sin `nodeId`. */
  fanoutTimeoutMs?: number;
};

/**
 * Decorador del Router del hub principal: reenvía al nodo que toque las peticiones con `nodeId`,
 * las de sesiones espejo y las respuestas a permisos/preguntas remotos, y agrega `loose.list`/`loose.runtimes`.
 */
export class NodeForwarder {
  private readonly fanoutTimeoutMs: number;

  constructor(private readonly d: NodeForwarderDeps) {
    this.fanoutTimeoutMs = d.fanoutTimeoutMs ?? DEFAULT_FANOUT_TIMEOUT_MS;
  }

  async dispatch(type: string, payload: unknown, ctx: CommandContext): Promise<unknown> {
    if (type === "loose.list") return this.looseList(payload, ctx);
    if (type === "loose.runtimes") return this.looseRuntimes(payload, ctx);
    if (type === "permissions.list") return this.permissionsList(payload, ctx);
    if (type === "permission.respond") return this.permissionRespond(payload, ctx);
    if (type === "questions.list") return this.questionsList(payload, ctx);
    if (type === "questions.answer") return this.questionsAnswer(payload, ctx);
    if (NODE_ID_FORWARDED.has(type as ClientMessageType)) {
      return this.forwardByNodeId(type as ClientMessageType, payload, ctx);
    }
    if (SESSION_FORWARDED.has(type as ClientMessageType)) {
      return this.forwardBySession(type as ClientMessageType, payload, ctx);
    }
    return this.d.inner.dispatch(type, payload, ctx);
  }

  private async looseList(payload: unknown, ctx: CommandContext): Promise<LooseSession[]> {
    const parsed = parsePayload("loose.list", payload);
    const { nodeId, ...rest } = parsed;
    if (nodeId) {
      const raw = await this.d.channel.call(nodeId, "loose.list", rest);
      const list = parseResponse("loose.list", raw);
      return list.map((s) => ({ ...s, nodeId }));
    }
    const localPromise = this.d.inner.dispatch("loose.list", rest, ctx) as Promise<LooseSession[]>;
    const nodes = this.d.channel.onlineNodes();
    const remotePromises = nodes.map(async (node): Promise<LooseSession[]> => {
      try {
        const raw = await this.d.channel.call(node.id, "loose.list", rest, this.fanoutTimeoutMs);
        return parseResponse("loose.list", raw).map((s) => ({ ...s, nodeId: node.id }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.d.bus.emit("notice", { level: "warning", message: `Could not list sessions from ${node.name}: ${msg}` });
        return [];
      }
    });
    const [local, ...remotes] = await Promise.all([localPromise, ...remotePromises]);
    const merged = [...local, ...remotes.flat()].sort((a, b) => b.updatedAt - a.updatedAt);
    return rest.limit !== undefined ? merged.slice(0, rest.limit) : merged;
  }

  private async looseRuntimes(payload: unknown, ctx: CommandContext): Promise<LooseRuntimeInfo[]> {
    const parsed = parsePayload("loose.runtimes", payload);
    if (parsed.nodeId) {
      const raw = await this.d.channel.call(parsed.nodeId, "loose.runtimes", {});
      return parseResponse("loose.runtimes", raw).map((r) => ({ ...r, nodeId: parsed.nodeId }));
    }
    const localPromise = this.d.inner.dispatch("loose.runtimes", {}, ctx) as Promise<LooseRuntimeInfo[]>;
    const nodes = this.d.channel.onlineNodes();
    const remotePromises = nodes.map(async (node): Promise<LooseRuntimeInfo[]> => {
      try {
        const raw = await this.d.channel.call(node.id, "loose.runtimes", {}, this.fanoutTimeoutMs);
        return parseResponse("loose.runtimes", raw).map((r) => ({ ...r, nodeId: node.id }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.d.bus.emit("notice", { level: "warning", message: `Could not list runtimes from ${node.name}: ${msg}` });
        return [];
      }
    });
    const [local, ...remotes] = await Promise.all([localPromise, ...remotePromises]);
    return [...local, ...remotes.flat()];
  }

  private async forwardByNodeId(type: ClientMessageType, payload: unknown, ctx: CommandContext): Promise<unknown> {
    const parsed = parsePayload(type, payload) as Record<string, unknown>;
    const nodeId = typeof parsed.nodeId === "string" ? parsed.nodeId : undefined;
    if (!nodeId) return this.d.inner.dispatch(type, payload, ctx);
    // Los adjuntos no cruzan al nodo (0051 §4): el archivo está en la máquina del principal.
    if (type === "session.start" && Array.isArray(parsed.attachments) && parsed.attachments.length) {
      throw new DomainError("invalid", "Attachments aren't available on remote nodes.");
    }
    const { nodeId: _drop, ...rest } = parsed;
    // El principal reenvía el origin ya calculado por el borde; el nodo lo usa tal cual (0051 §2).
    const body = type === "session.start" && ctx.origin ? { ...rest, origin: ctx.origin } : rest;
    const raw = await this.d.channel.call(nodeId, type, body);
    const checked = parseResponse(type, raw);
    if (type === "loose.continue" || type === "session.start") {
      return this.d.mirror.register(nodeId, checked as SessionSummary);
    }
    return checked;
  }

  private async forwardBySession(type: ClientMessageType, payload: unknown, ctx: CommandContext): Promise<unknown> {
    const parsed = parsePayload(type, payload) as { sessionId: string; attachments?: unknown[] };
    const record = this.d.sessions.get(parsed.sessionId);
    if (!record?.nodeId) return this.d.inner.dispatch(type, payload, ctx);
    // Los adjuntos no cruzan al nodo (0051 §4); la voz sí porque es solo texto.
    if (type === "session.send" && Array.isArray(parsed.attachments) && parsed.attachments.length) {
      throw new DomainError("invalid", "Attachments aren't available on remote nodes.");
    }
    // El origin viaja en el payload por el canal autenticado; el nodo no lo recalcula (0051 §2).
    const body = (type === "session.send" || type === "session.interrupt") && ctx.origin ? { ...parsed, origin: ctx.origin } : parsed;
    const raw = await this.d.channel.call(record.nodeId, type, body);
    const checked = parseResponse(type, raw);
    if (type === "session.configure") {
      return this.d.mirror.updateSettings(record.nodeId, checked as SessionSummary);
    }
    return checked;
  }

  private async permissionsList(payload: unknown, ctx: CommandContext): Promise<PermissionRequest[]> {
    const local = (await this.d.inner.dispatch("permissions.list", payload, ctx)) as PermissionRequest[];
    return [...local, ...this.d.remotePermissions.list()];
  }

  private async permissionRespond(payload: unknown, ctx: CommandContext): Promise<unknown> {
    const parsed = parsePayload("permission.respond", payload);
    const nodeId = this.d.remotePermissions.nodeForPermission(parsed.requestId);
    if (!nodeId) return this.d.inner.dispatch("permission.respond", payload, ctx);
    const raw = await this.d.channel.call(nodeId, "permission.respond", parsed);
    return parseResponse("permission.respond", raw);
  }

  private async questionsList(payload: unknown, ctx: CommandContext): Promise<QuestionSet[]> {
    const parsed = parsePayload("questions.list", payload);
    const local = (await this.d.inner.dispatch("questions.list", parsed, ctx)) as QuestionSet[];
    return [...local, ...this.d.remotePermissions.listQuestions(parsed)].sort((a, b) => b.createdAt - a.createdAt);
  }

  private async questionsAnswer(payload: unknown, ctx: CommandContext): Promise<unknown> {
    const parsed = parsePayload("questions.answer", payload);
    const nodeId = this.d.remotePermissions.nodeForQuestion(parsed.setId);
    if (!nodeId) return this.d.inner.dispatch("questions.answer", payload, ctx);
    if (ctx.actor.kind !== "human") throw new DomainError("forbidden", "Only the user can answer questions.");
    const raw = await this.d.channel.call(nodeId, "questions.answer", parsed);
    const updated = parseResponse("questions.answer", raw);
    this.d.remotePermissions.recordQuestion(nodeId, updated);
    return updated;
  }
}

function parsePayload<T extends ClientMessageType>(type: T, payload: unknown) {
  const parsed = ClientMessages[type].safeParse(payload ?? {});
  if (!parsed.success) throw new DomainError("invalid_payload", formatIssues(parsed.error));
  return parsed.data as import("../protocol/index.ts").ClientPayload<T>;
}

function parseResponse<T extends ClientMessageType>(type: T, result: unknown) {
  const checked = ClientResponses[type].safeParse(result);
  if (!checked.success) {
    console.error(`[node-forwarder] respuesta de ${type} fuera de contrato: ${formatIssues(checked.error)}`);
    throw new DomainError("internal", "The node produced an invalid response.");
  }
  return checked.data as import("../protocol/index.ts").ClientResponse<T>;
}
