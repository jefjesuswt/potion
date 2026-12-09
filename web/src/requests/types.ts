// Formas del protocolo que usa la tarjeta 1.2 (mismo formato que el hub:
// hub/src/protocol/hub-messages.ts, questions.ts y plan.ts). Locales para no
// traer zod al render; el HubClient valida el WS aparte (gen.ts).
export interface PermissionRequest {
  requestId: string;
  sessionId: string;
  personaId: string;
  personaName?: string;
  toolName: string;
  displayName?: string;
  description?: string;
  inputSummary: string;
  blockedPath?: string;
  decisionReason?: string;
  defaultToNo?: boolean;
  canRemember: boolean;
  /** Blast radius: qué se perdería (una línea por parte destructiva). */
  impact?: string;
  createdAt: number;
}

export type PermissionDecision = "allow" | "deny";

export interface QuestionOption {
  id: string;
  text: string;
  detail?: string;
  recommended?: boolean;
}

export interface Question {
  id: string;
  title: string;
  group?: string;
  header?: string;
  context?: string;
  key?: boolean;
  multiple?: boolean;
  options: QuestionOption[];
  decided?: string;
}

export interface QuestionAnswer {
  options: string[];
  note: string;
}

export type QuestionSetStatus = "pending" | "answered" | "expired";

export interface QuestionSet {
  id: string;
  sessionId: string;
  personaId: string;
  personaName?: string;
  source: "ask" | "clarify";
  toolUseId?: string;
  title?: string;
  subtitle?: string;
  questions: Question[];
  status: QuestionSetStatus;
  answers: Record<string, QuestionAnswer> | null;
  createdAt: number;
  resolvedAt: number | null;
}

/** Id reservado de «Otra»: la respuesta es la nota (hub/src/protocol/questions.ts). */
export const OTHER_OPTION_ID = "other";

export type PlanStatus = "pending" | "changes_requested" | "approved" | "expired";

export interface PlanVersionMeta {
  version: number;
  author: "agent" | "user";
  createdAt: number;
  path: string | null;
}

export interface PlanComment {
  id: string;
  version: number;
  block: number;
  quote: string;
  text: string;
  createdAt: number;
  sent: boolean;
}

export interface PlanReview {
  id: string;
  sessionId: string;
  personaId: string;
  projectDir: string;
  title: string;
  status: PlanStatus;
  awaiting: boolean;
  versions: PlanVersionMeta[];
  comments: PlanComment[];
  createdAt: number;
  updatedAt: number;
}
