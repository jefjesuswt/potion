import { z } from "zod";
import { SessionEvent, SessionState } from "./session-event.ts";
import { Card } from "./board.ts";
import { Debate } from "./debate.ts";
import { ErrorCode } from "./error-codes.ts";
import { EffortLevel, PermissionMode, SessionSettings } from "./session-settings.ts";
import { BackgroundCommand } from "./terminal.ts";
import { BrowserEvents } from "./browser.ts";
import { ConnectorEvents } from "./connectors.ts";
import { CrewEvents } from "./crew.ts";
import { Routine } from "./routine.ts";
import { MemoryProposal } from "./memory.ts";
import { PlanReview } from "./plan.ts";
import { QuestionSet } from "./questions.ts";
import { NodeSummary } from "./nodes.ts";
import { PushPayload } from "./push.ts";

export const PersonaSummary = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string(),
  model: z.string(),
  /** "claude" u "opencode": qué modelos, modos y cuota tienen sentido para sus sesiones. */
  runtime: z.string(),
  color: z.string().optional(),
  shape: z.string().optional(),
  /** Ajustes por defecto de sus sesiones nuevas (el modelo es `model`). */
  effort: EffortLevel.nullable().optional(),
  permissionMode: PermissionMode.optional(),
  /** Caracteres actuales de MEMORY.md (sobre MEMORY_MAX). */
  memoryChars: z.number().int().nonnegative().optional(),
});

export const SessionKind = z.enum(["persona", "loose"]);
export type SessionKind = z.infer<typeof SessionKind>;

/** Quién abrió la sesión (docs/features/chats-de-agentes.md). Solo las tuyas («you») son chats tuyos; el resto son tareas de agentes. */
export const SessionStarter = z.enum(["you", "agent", "review", "arena", "debate", "routine"]);
export type SessionStarter = z.infer<typeof SessionStarter>;

export const SessionSummary = SessionSettings.extend({
  id: z.string(),
  personaId: z.string(),
  /** "persona" (por defecto) o "loose" (sesión suelta sin persona). */
  kind: SessionKind.optional(),
  /** Runtime de la sesión ("claude", "opencode", "agy"). */
  runtime: z.string().optional(),
  /** Nodo en el que corre la sesión; ausente = máquina del hub principal. */
  nodeId: z.string().optional(),
  projectDir: z.string(),
  /** Proyecto al que pertenece (docs/features/selector-environment.md): el repo principal si `projectDir` es un worktree;
   * null = chat sin carpeta («No environment»). Ausente en hubs anteriores: usa `projectDir`. */
  environment: z.string().nullable().optional(),
  title: z.string(),
  state: SessionState,
  /** Sesión que la lanzó (el coordinador), si no la abriste tú. */
  parentSessionId: z.string().nullable(),
  /** Ausente en hubs anteriores: «agent» si tiene parentSessionId, si no «you». */
  startedBy: SessionStarter.optional(),
  /** El último mensaje (tuyo o del agente), para la lista de conversaciones. */
  preview: z.string().optional(),
  /** Por qué quedó en `stopped`/`error` (fin normal, error, kill, reinicio del hub, parada pedida…). */
  stopReason: z.string().optional(),
  /** Cuándo se paró, en ms. Solo con `stopReason`. */
  stoppedAt: z.number().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type SessionSummary = z.infer<typeof SessionSummary>;

export const PermissionRequest = z.object({
  requestId: z.string(),
  sessionId: z.string(),
  personaId: z.string(),
  toolName: z.string(),
  displayName: z.string().optional(),
  description: z.string().optional(),
  inputSummary: z.string(),
  blockedPath: z.string().optional(),
  decisionReason: z.string().optional(),
  defaultToNo: z.boolean().optional(),
  canRemember: z.boolean(),
  /** Blast radius: qué se perdería si se permite (una línea por parte destructiva). */
  impact: z.string().optional(),
  createdAt: z.number(),
});
export type PermissionRequest = z.infer<typeof PermissionRequest>;

export const FolderEntry = z.object({ name: z.string(), path: z.string(), isGit: z.boolean() });
export const FolderListing = z.object({ path: z.string(), parent: z.string().nullable(), home: z.string(), entries: z.array(FolderEntry) });
export const GithubRepo = z.object({ nameWithOwner: z.string(), description: z.string(), isPrivate: z.boolean(), updatedAt: z.string() });

export const ChangedFile = z.object({ path: z.string(), status: z.string(), added: z.number(), removed: z.number() });
export const WorkspaceChanges = z.object({
  projectDir: z.string(),
  isGit: z.boolean(),
  branch: z.string().nullable(),
  /** La carpeta es un worktree enlazado (p. ej. el de una tarjeta), no el repo principal. */
  worktree: z.boolean().optional(),
  /** Sesión sin carpeta (solo chat, en `<POTION_HOME>/chats`): «No environment». */
  chat: z.boolean().optional(),
  files: z.array(ChangedFile),
});
export const MemoryNote = z.object({ title: z.string(), file: z.string(), hook: z.string() });

export const QuotaWindow = z.object({ utilization: z.number(), resetsAt: z.number().optional() });
export const Quota = z.object({
  status: z.string(),
  fiveHour: QuotaWindow.optional(),
  sevenDay: QuotaWindow.optional(),
  updatedAt: z.number(),
});
export type Quota = z.infer<typeof Quota>;

/** Funciones de la app que el hub anuncia: la UI muestra cada botón por su capacidad, sin comparar versiones. */
export const HubCapability = z.enum(["voice", "attachments"]);
export type HubCapability = z.infer<typeof HubCapability>;

/** Mensajes hub → app. */
export const HubMessages = {
  welcome: z.object({
    /** Versión del protocolo. */
    hubVersion: z.string(),
    /** Versión del protocolo (0.39.0): `hubVersion` se queda por compatibilidad, pero el nombre engaña. */
    protocolVersion: z.string(),
    /** Lo que este hub sabe hacer (`voice`, `attachments`); ausente en hubs viejos. */
    capabilities: z.array(HubCapability).optional(),
    /** Versión de Potion (VERSION), la que se muestra al usuario. */
    potionVersion: z.string().optional(),
    /** Commit del que salió el hub ("dev" si corre desde el código). */
    potionCommit: z.string().optional(),
    lastSeq: z.number(),
    quota: Quota.nullable(),
  }),
  /** `result` depende del mensaje respondido: ver ClientResponses (client-responses.ts). */
  ack: z.object({ replyTo: z.string(), result: z.unknown() }),
  error: z.object({ replyTo: z.string().optional(), code: ErrorCode, message: z.string() }),
  "session.event": z.object({ seq: z.number().nullable(), sessionId: z.string(), ts: z.number(), event: SessionEvent }),
  /** `title`: la sesión cambió de título (el generado tras su primer turno). */
  /** `settings` va cuando cambian el modelo, el esfuerzo o el modo (p. ej. al aprobar un plan, que sale del modo plan). */
  "session.status": z.object({ sessionId: z.string(), state: SessionState, title: z.string().optional(), settings: SessionSettings.optional() }),
  "permission.requested": PermissionRequest,
  "permission.resolved": z.object({ requestId: z.string(), decision: z.enum(["allow", "deny", "expired"]) }),
  quota: Quota,
  "board.changed": Card,
  /** Un debate cambió: le toca a otro, alguien habló o pasó, o se cerró. */
  "debate.changed": Debate,
  /** Salida de una shell abierta con terminal.open (texto UTF-8 con sus secuencias de escape). */
  "terminal.output": z.object({ terminalId: z.string(), data: z.string() }),
  /** La shell terminó; el terminalId ya no vale. */
  "terminal.exit": z.object({ terminalId: z.string(), exitCode: z.number().nullable() }),
  /** Un comando en segundo plano de un agente empezó o cambió de estado. */
  "command.changed": BackgroundCommand,
  /** Una rutina se creó, actualizó o cambió su última corrida. */
  "routine.changed": Routine,
  "routine.deleted": z.object({ routineId: z.string() }),
  /** Se creó o cambió una persona (desde cualquier cliente o agente): la lista entera, como `personas.list`. */
  "personas.changed": z.array(PersonaSummary),
  /** Una propuesta de memoria (reflect) cambió o se creó. */
  "memory.proposal.changed": MemoryProposal,
  /** Un plan cambió: versión nueva, comentario, edición, aprobado o devuelto (docs/decisions/0040). */
  "plan.changed": PlanReview,
  /** Un set de preguntas del agente se abrió, se respondió o caducó (docs/features/clarify.md). */
  "questions.changed": QuestionSet,
  /** La lista de nodos cambió (emparejado, conectado, desconectado o borrado). */
  "nodes.changed": z.array(NodeSummary),
  notice: z.object({ level: z.enum(["info", "warning", "error"]), message: z.string() }),
  /** Aviso para Android en segundo plano (0052, opción a): la app publica la notificación local. */
  "push.notify": z.object({ payload: PushPayload }),
  /** Retira el aviso con ese `tag` (permiso resuelto, plan respondido, etc.). */
  "push.cancel": z.object({ tag: z.string().min(1) }),
  ...BrowserEvents,
  ...ConnectorEvents,
  ...CrewEvents,
} as const;

export type HubMessageType = keyof typeof HubMessages;
export type HubPayload<T extends HubMessageType> = z.infer<(typeof HubMessages)[T]>;
export type HubEnvelope<T extends HubMessageType = HubMessageType> = { type: T; ts: number; payload: HubPayload<T> };
