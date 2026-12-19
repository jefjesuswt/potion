// Formas del WS que usa el chat (client-responses.ts / hub-messages.ts del hub).
// Solo lo que pinta la tarjeta 1.1; sesiones y tablero aportan sus tipos.

/** Lo mínimo que necesita el chat para nombres (lo pasa la 1.3). */
export interface PersonaRef {
  id: string;
  name: string;
  role?: string;
  color?: string;
  shape?: string;
  /** Ajustes por defecto de sus sesiones nuevas (personas.list). */
  runtime?: string;
  model?: string;
  effort?: string | null;
  permissionMode?: string;
}

/** Slash command offered by `session.commands` / `runtime.commands`. */
export interface SlashCommand {
  name: string;
  description: string;
  source: "builtin" | "command" | "skill" | "plugin" | "project";
}

export interface AttachmentInfo {
  id: string;
  name: string;
  mime: string;
  size: number;
  kind: string;
}

export interface MessageFrom {
  kind: "agent" | "potion";
  sessionId?: string;
  personaId?: string;
  topic?: string;
}

export interface SessionEventPayload {
  seq: number | null;
  sessionId: string;
  ts: number;
  event: {
    kind: string;
    text?: string;
    mode?: string;
    from?: MessageFrom;
    source?: string;
    attachments?: AttachmentInfo[];
    messageId?: string;
    delta?: string;
    verdict?: string;
    reason?: string;
    toolUseId?: string;
    name?: string;
    summary?: string;
    input?: unknown;
    output?: string;
    isError?: boolean;
    /** El hub lo registró con el agente en un turno: espera a entrar («Queued»). */
    duringTurn?: boolean;
    /** Nombre del comando si el `user_message` se ejecutó como comando (sin él, texto normal). */
    command?: string;
    outcome?: string;
    costUsd?: number;
    numTurns?: number;
    usage?: { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheCreationTokens: number };
    message?: string;
  };
}

export interface ModelOption {
  value: string;
  displayName: string;
  efforts: string[];
  runtime?: string;
}

export interface ChangedFile {
  path: string;
  status: string;
  added: number;
  removed: number;
}

export interface WorkspaceChanges {
  projectDir: string;
  isGit: boolean;
  branch: string | null;
  worktree?: boolean;
  chat?: boolean;
  files?: ChangedFile[];
}

export interface QuotaWindow {
  utilization: number;
  resetsAt?: number;
}

export interface Quota {
  fiveHour?: QuotaWindow;
  sevenDay?: QuotaWindow;
}

export interface RuntimeUsage {
  fiveHour: { tokens: number; costUsd: number };
  sevenDay: { tokens: number; costUsd: number };
}
