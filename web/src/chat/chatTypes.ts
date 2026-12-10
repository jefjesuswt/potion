// Formas del WS que usa el chat (client-responses.ts / hub-messages.ts del hub).
// Solo lo que pinta la tarjeta 1.1; el resto de dominios lo trae su tarjeta.

export interface PersonaSummary {
  id: string;
  name: string;
  role: string;
  model: string;
  runtime: string;
  color?: string;
  effort?: string | null;
  permissionMode?: string;
}

/** Lo mínimo que necesita el chat para nombres (lo que pasa la 1.3). */
export interface PersonaRef {
  id: string;
  name: string;
}

export interface SessionSummary {
  id: string;
  personaId: string;
  projectDir: string;
  environment?: string | null;
  title: string;
  state: string;
  model: string;
  effort?: string | null;
  permissionMode: string;
  runtime?: string;
  startedBy?: string;
  updatedAt: number;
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
  };
}

export interface ModelOption {
  value: string;
  displayName: string;
  efforts: string[];
  runtime?: string;
}

export interface WorkspaceChanges {
  projectDir: string;
  isGit: boolean;
  branch: string | null;
  worktree?: boolean;
  chat?: boolean;
}

export interface BoardCard {
  id: string;
  title: string;
  status: string;
  archived?: boolean;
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
