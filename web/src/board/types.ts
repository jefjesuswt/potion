// Tipos del tablero web (1.4): espejo TS de hub/src/protocol/board.ts +
// SessionSummary. El generado (protocol/gen.ts) solo lista tipos de mensaje,
// así que las formas van aquí a mano y las cubre pipeline.test.ts.
export type CardStatus =
  | "backlog"
  | "ready"
  | "in_progress"
  | "review"
  | "verified"
  | "done"
  | "blocked";

export type SessionState =
  | "queued"
  | "starting"
  | "idle"
  | "running"
  | "waiting_permission"
  | "stopped"
  | "error";

export function isLive(state: SessionState): boolean {
  return state !== "stopped" && state !== "error";
}

export interface SessionSummary {
  id: string;
  personaId: string;
  projectDir: string;
  title: string;
  state: SessionState;
  createdAt: number;
  updatedAt: number;
}

/** PersonaSummary de personas.list (hub-messages): lo usan el tablero y Ajustes → Personas. */
export interface PersonaSummary {
  id: string;
  name: string;
  role: string;
  model: string;
  runtime: string;
  color?: string;
  shape?: string;
  effort?: string | null;
  permissionMode?: "default" | "acceptEdits" | "plan" | "dontAsk" | "auto";
  /** Caracteres actuales de MEMORY.md (memoria-reflect.md). */
  memoryChars?: number;
}

export type GateStepStatus = "pending" | "running" | "passed" | "failed";

export interface GateStep {
  name: string;
  status: GateStepStatus;
  durationMs?: number;
  output?: string;
}

export interface GateRun {
  status: "running" | "passed" | "failed";
  stage?: "turn" | "review";
  only?: string;
  steps: GateStep[];
  fingerprint?: string;
  head?: string;
  dirty?: boolean;
  startedAt: number;
  finishedAt?: number;
}

export interface Verdict {
  id: string;
  verdict: "PASS" | "FAIL" | "BLOCKED";
  reason: string;
  evidenceIds: string[];
  by: { kind: "human" } | { kind: "session"; sessionId: string; personaId: string };
  ownerSessionId?: string;
  createdAt: number;
}

export type Actor = { kind: "human" } | { kind: "session"; sessionId: string; personaId: string };

export interface Evidence {
  id: string;
  path: string;
  kind: "test" | "screenshot" | "video" | "log" | "trace" | "other";
  addedBy: { kind: "human" } | { kind: "session"; sessionId: string; personaId: string };
  addedAt: number;
}

export interface ArenaAttempt {
  id: string;
  personaId: string;
  sessionId: string;
  dir: string;
  branch: string;
  status: "working" | "done";
  gateRun?: GateRun;
  added?: number;
  removed?: number;
  score?: number;
  reason?: string;
}

export interface Arena {
  status: "running" | "judging" | "decided" | "promoted" | "discarded";
  judgePersonaId: string;
  attempts: ArenaAttempt[];
  winnerId?: string;
  error?: string;
  promotedId?: string;
}

export interface CardComment {
  id: string;
  text: string;
  by?: Actor;
  createdAt: number;
}

export interface Card {
  id: string;
  projectDir: string;
  environment?: string;
  title: string;
  body: string;
  feature?: string;
  status: CardStatus;
  ownerSessionId?: string;
  assignees: string[];
  blockedReason?: string;
  evidence: Evidence[];
  verdicts: Verdict[];
  comments: CardComment[];
  gateRun?: GateRun;
  gateFailures?: number;
  gateHistory?: GateRun[];
  arena?: Arena;
  archivedAt?: number;
  archivedFrom?: CardStatus;
  archiveReason?: string;
  createdAt: number;
  updatedAt: number;
}

export const ALL_STATUSES: CardStatus[] = [
  "backlog",
  "ready",
  "in_progress",
  "review",
  "verified",
  "done",
  "blocked",
];

export const STATUS_LABEL: Record<CardStatus, string> = {
  backlog: "Backlog",
  ready: "Ready",
  in_progress: "In progress",
  review: "Review",
  verified: "Verified",
  done: "Done",
  blocked: "Blocked",
};
