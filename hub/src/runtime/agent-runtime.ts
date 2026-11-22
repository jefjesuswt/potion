import type { Quota, SessionEvent } from "../protocol/index.ts";
import type { Persona } from "../personas/persona.ts";

/** Lo que el runtime necesita para arrancar una sesión de agente. */
export type RuntimeStartSpec = {
  persona: Persona;
  projectDir: string;
  systemPromptAppend: string;
  /** Id de sesión del propio runtime, para reanudar (`resume`). */
  resumeId?: string;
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

/** Puerto hacia un runtime de agente (Claude Code vía SDK, opencode…). */
export interface AgentRuntime {
  start(spec: RuntimeStartSpec, callbacks: RuntimeCallbacks): AgentSession;
}
