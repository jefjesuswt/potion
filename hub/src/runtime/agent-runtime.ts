import type { ZodRawShape } from "zod";
import type { McpConnector, ModelOption, QuestionAnswers, QuestionDraft, Quota, RuntimeUsage, SessionEvent, SessionSettings, SlashCommand, CommandOutput } from "../protocol/index.ts";
import type { Persona } from "../personas/persona.ts";

/**
 * Herramienta que el hub ofrece al agente (p. ej. session_start para el coordinador).
 * Es neutral: cada runtime la expone a su manera (Claude, como servidor MCP "potion").
 */
export type HubTool = {
  name: string;
  description: string;
  input: ZodRawShape;
  run(args: Record<string, unknown>, call?: HubToolCall): Promise<{ text: string; isError?: boolean }>;
};

/** Lo que el runtime sabe de una llamada: su cancelación y el id del tool_use (si lo da). */
export type HubToolCall = { signal?: AbortSignal; toolUseId?: string };

/** Lo que el runtime necesita para arrancar una sesión de agente. */
export type RuntimeStartSpec = {
  persona: Persona;
  projectDir: string;
  /** Modelo, esfuerzo y modo de permisos de la sesión (los de la persona, salvo que se cambiaran). */
  settings: SessionSettings;
  systemPromptAppend: string;
  /** Id de sesión del propio runtime, para reanudar (`resume`). */
  resumeId?: string;
  /** Con `resumeId`: crea una copia (fork) en el primer turno en vez de continuar sobre la original. */
  fork?: boolean;
  /** Herramientas del runtime prohibidas además de las de la persona (p. ej. las del rol). */
  extraDeniedTools?: string[];
  /** Herramientas del hub que el agente puede usar. */
  hubTools?: HubTool[];
  /** Servidores MCP externos por stdio (p. ej. el navegador compartido), por nombre. No piden permiso. */
  mcpServers?: Record<string, { command: string; args: string[] }>;
};

export type PermissionAsk = {
  requestId: string;
  toolName: string;
  input: Record<string, unknown>;
  displayName?: string;
  description?: string;
  blockedPath?: string;
  decisionReason?: string;
  defaultToNo?: boolean;
  /** El runtime puede recordar la decisión ("no volver a preguntar"). */
  canRemember: boolean;
};

export type PermissionAnswer =
  /** `updatedInput`: la entrada con la que corre la herramienta (p. ej. el plan editado de ExitPlanMode). */
  | { behavior: "allow"; remember?: boolean; updatedInput?: Record<string, unknown> }
  | { behavior: "deny"; message: string };

/** Un comando en segundo plano que empezó o cambió de estado. Lo que no cambia, se omite. */
export type CommandReport = { commandId: string; description?: string; status?: "running" | "completed" | "failed" | "stopped" };

/** Lo que el runtime ve de los subagentes y de quién dice cada mensaje (docs/features/plan-y-subagentes.md). */
export type CrewEvent =
  | { kind: "agent_started"; taskId: string; toolUseId?: string; type: string; description: string; depth: number }
  | { kind: "agent_progress"; taskId: string; tokens: number; toolUses: number; durationMs: number; lastTool?: string; summary?: string }
  | {
      kind: "agent_ended"; taskId: string; status: "done" | "failed" | "stopped";
      summary?: string; tokens?: number; toolUses?: number; durationMs?: number;
    }
  /** Un mensaje del modelo: del agente principal (`parentToolUseId` null) o del subagente lanzado por ese tool_use. */
  | { kind: "frame"; parentToolUseId: string | null; model?: string; contextTokens?: number; toolUseIds: string[] };

/** Lo que el runtime informa hacia fuera. Lo implementa SessionService. */
export interface RuntimeCallbacks {
  onEvent(event: SessionEvent): void;
  onRuntimeSessionId(runtimeSessionId: string): void;
  onQuota(quota: Quota): void;
  onExit(error?: string): void;
  askPermission(ask: PermissionAsk, signal: AbortSignal): Promise<PermissionAnswer>;
  /** Preguntas al usuario (AskUserQuestion). null: caducaron sin respuesta. Sin esto, van como permiso. */
  askQuestions?(draft: QuestionDraft, signal: AbortSignal): Promise<QuestionAnswers | null>;
  /** Modelos que el runtime sabe usar (opcional: solo si puede consultarlos). */
  onModels?(models: ModelOption[]): void;
  /** Comandos en segundo plano (opcional), con cómo leer su salida o detenerlos mientras la sesión vive. */
  onCommand?(command: CommandReport, readOutput?: () => Promise<CommandOutput>, stop?: () => Promise<void>): void;
  /** Los MCP con los que arrancó la sesión (opcional: solo si el runtime los anuncia). */
  onConnectors?(connectors: McpConnector[]): void;
  /** Subagentes y autor de cada mensaje (opcional: solo si el runtime los conoce). */
  onCrew?(event: CrewEvent): void;
  /** Comandos de barra que esa sesión tiene ahora (opcional: Claude los saca del SDK). */
  onCommands?(commands: SlashCommand[]): void;
}

/** Un adjunto resuelto a su ruta absoluta dentro del cwd real de la sesión (0051 §4). */
export type AgentAttachment = { id: string; name: string; mime: string; size: number; kind: "image" | "pdf" | "text"; path: string };

/** Una sesión viva de agente. */
export interface AgentSession {
  /** steer: entra en el turno en curso tras la herramienta actual. queue: espera al final del turno. */
  send(text: string, mode: "steer" | "queue", attachments?: AgentAttachment[]): void;
  interrupt(): Promise<void>;
  stop(): void;
  /** Cambia los ajustes en vivo. Solo existe si el runtime tiene la capacidad `liveSettings`. */
  configure?(settings: SessionSettings): Promise<void>;
  /** Comandos disponibles en esta sesión viva, si el runtime los conoce en caliente (Claude). */
  commands?(): Promise<SlashCommand[]>;
}

/** Lo que un runtime sabe hacer. El hub degrada lo que no esté (p. ej. steer → cola). Cada runtime tiene su propio límite de concurrencia. */
export type RuntimeCapabilities = {
  /** Un mensaje puede entrar en el turno en curso. Si no, se encola para el siguiente. */
  steer: boolean;
  /** Puede usar las herramientas del hub (MCP "potion"). */
  hubTools: boolean;
  /** Puede cambiar modelo, esfuerzo y modo de permisos sin reiniciar la sesión. */
  liveSettings: boolean;
};

/** Puerto hacia un runtime de agente (Claude Code vía SDK, opencode…). */
export interface AgentRuntime {
  readonly capabilities: RuntimeCapabilities;
  start(spec: RuntimeStartSpec, callbacks: RuntimeCallbacks): AgentSession;
  /** Modelos que ofrece, si sabe consultarlos sin abrir una sesión (opencode). */
  listModels?(): Promise<ModelOption[]>;
  /** Lo usado últimamente, si no lo informa como cuota durante las sesiones (opencode). */
  usage?(): Promise<RuntimeUsage>;
  /** Comandos de barra que entiende en [projectDir]. */
  commands?(projectDir: string): SlashCommand[];
  /** El título que el propio runtime le puso a la sesión, si genera uno (no el primer mensaje). */
  sessionTitle?(runtimeSessionId: string, projectDir: string): Promise<string | undefined>;
}
