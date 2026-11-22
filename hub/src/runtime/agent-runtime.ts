import type { ZodRawShape } from "zod";
import type { Quota, SessionEvent } from "../protocol/index.ts";
import type { Persona } from "../personas/persona.ts";

/**
 * Herramienta que el hub ofrece al agente (p. ej. session_start para el coordinador).
 * Es neutral: cada runtime la expone a su manera (Claude, como servidor MCP "potion").
 */
export type HubTool = {
  name: string;
  description: string;
  input: ZodRawShape;
  run(args: Record<string, unknown>): Promise<{ text: string; isError?: boolean }>;
};

/** Lo que el runtime necesita para arrancar una sesión de agente. */
export type RuntimeStartSpec = {
  persona: Persona;
  projectDir: string;
  systemPromptAppend: string;
  /** Id de sesión del propio runtime, para reanudar (`resume`). */
  resumeId?: string;
  /** Herramientas del runtime prohibidas además de las de la persona (p. ej. las del rol). */
  extraDeniedTools?: string[];
  /** Herramientas del hub que el agente puede usar. */
  hubTools?: HubTool[];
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
  | { behavior: "allow"; remember?: boolean }
  | { behavior: "deny"; message: string };

/** Lo que el runtime informa hacia fuera. Lo implementa SessionService. */
export interface RuntimeCallbacks {
  onEvent(event: SessionEvent): void;
  onRuntimeSessionId(runtimeSessionId: string): void;
  onQuota(quota: Quota): void;
  onExit(error?: string): void;
  askPermission(ask: PermissionAsk, signal: AbortSignal): Promise<PermissionAnswer>;
}

/** Una sesión viva de agente. */
export interface AgentSession {
  /** steer: entra en el turno en curso tras la herramienta actual. queue: espera al final del turno. */
  send(text: string, mode: "steer" | "queue"): void;
  interrupt(): Promise<void>;
  stop(): void;
}

/** Lo que un runtime sabe hacer. El hub degrada lo que no esté (p. ej. steer → cola). */
export type RuntimeCapabilities = {
  /** Un mensaje puede entrar en el turno en curso. Si no, se encola para el siguiente. */
  steer: boolean;
  /** Puede usar las herramientas del hub (MCP "potion"). */
  hubTools: boolean;
  /** Cuenta para el límite de sesiones concurrentes (la cuota de Claude). */
  countsTowardLimit: boolean;
};

/** Puerto hacia un runtime de agente (Claude Code vía SDK, opencode…). */
export interface AgentRuntime {
  readonly capabilities: RuntimeCapabilities;
  start(spec: RuntimeStartSpec, callbacks: RuntimeCallbacks): AgentSession;
}
