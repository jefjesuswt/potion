// Datos de prueba para la tarjeta 1.2: los fixtures del protocolo
// (protocol/examples/question-sets.json, plan-reviews.json, plan-version.json)
// más un permiso con y sin impacto destructivo (blast-radius.md).
import type { PermissionRequest, PlanReview, QuestionSet } from "./types.ts";

export const clarifySet: QuestionSet = {
  id: "qs-clarify-1",
  sessionId: "s-1",
  personaId: "kai",
  personaName: "Kai",
  source: "clarify",
  toolUseId: "toolu_clarify_1",
  title: "Clarify: notificaciones push",
  subtitle: "Marca una opción por pregunta. La recomendada viene marcada; deja una nota si quieres otra cosa.",
  status: "pending",
  createdAt: 1764000000000,
  resolvedAt: null,
  answers: null,
  questions: [
    {
      id: "Q1",
      group: "A. Alcance",
      title: "¿Las notificaciones son solo de permisos o de todo lo que espera al usuario?",
      key: true,
      context: "Hoy solo `push-dispatcher.ts` avisa de permisos (`permission.requested`).",
      options: [
        { id: "a", text: "Todo lo que espera al usuario", detail: "Permisos, preguntas y tarjetas en review.", recommended: true },
        { id: "b", text: "Solo permisos" },
      ],
    },
    {
      id: "Q2",
      group: "A. Alcance",
      title: "¿Qué plataformas entran en la primera versión?",
      multiple: true,
      options: [
        { id: "a", text: "Android", recommended: true },
        { id: "b", text: "Escritorio (GPUI)" },
        { id: "c", text: "Web" },
      ],
    },
    {
      id: "Q3",
      group: "A. Alcance",
      title: "¿Dónde está la cuenta de ntfy que usa el hub?",
      options: [],
    },
    {
      id: "Q7",
      group: "C. Ya decidido",
      title: "¿Usamos ntfy o FCM?",
      options: [],
      decided: "Decidido el 2026-11-20: ntfy (docs/decisions/0005).",
    },
  ],
};

export const answeredSet: QuestionSet = {
  ...clarifySet,
  id: "qs-ask-1",
  source: "ask",
  title: undefined,
  status: "answered",
  resolvedAt: 1764000100000,
  answers: {
    Q1: { options: ["a"], note: "" },
    Q2: { options: ["a", "b"], note: "Escritorio primero" },
  },
};

export const expiredSet: QuestionSet = {
  ...clarifySet,
  id: "qs-exp-1",
  status: "expired",
  resolvedAt: 1764000200000,
  answers: null,
};

export const destructivePermission: PermissionRequest = {
  requestId: "perm-1",
  sessionId: "s-1",
  personaId: "kai",
  personaName: "Kai",
  toolName: "Bash",
  displayName: "Bash",
  description: "Run a shell command in the project.",
  inputSummary: "rm -rf build",
  canRemember: true,
  defaultToNo: true,
  impact: "rm deletes 2 files (8 KB): build",
  createdAt: 1764000000000,
};

export const plainPermission: PermissionRequest = {
  requestId: "perm-2",
  sessionId: "s-1",
  personaId: "kai",
  personaName: "Kai",
  toolName: "Read",
  displayName: "Read",
  inputSummary: "src/index.ts",
  canRemember: true,
  createdAt: 1764000000000,
};

export const pendingPlan: PlanReview = {
  id: "plan-1",
  sessionId: "s-1",
  personaId: "kai",
  projectDir: "/home/user/potion",
  title: "Add a README",
  status: "pending",
  awaiting: true,
  versions: [
    { version: 1, author: "agent", createdAt: 1764001000000, path: ".potion/plans/s-1-v1.md" },
    { version: 2, author: "agent", createdAt: 1764001300000, path: ".potion/plans/s-1-v2.md" },
  ],
  comments: [
    {
      id: "c-1",
      version: 1,
      block: 1,
      quote: "1. Write the intro.",
      text: "Say what the project is for, in one sentence.",
      createdAt: 1764001100000,
      sent: true,
    },
    {
      id: "c-2",
      version: 2,
      block: 3,
      quote: "3. Add a license section.",
      text: "Which license? We use MIT.",
      createdAt: 1764001400000,
      sent: false,
    },
  ],
  createdAt: 1764001000000,
  updatedAt: 1764001400000,
};

export const approvedPlan: PlanReview = {
  id: "plan-2",
  sessionId: "s-2",
  personaId: "ada",
  projectDir: "/home/user/potion",
  title: "Split the board service",
  status: "approved",
  awaiting: false,
  versions: [
    { version: 1, author: "agent", createdAt: 1763990000000, path: null },
    { version: 2, author: "user", createdAt: 1763990200000, path: ".potion/plans/s-2-v2.md" },
  ],
  comments: [],
  createdAt: 1763990000000,
  updatedAt: 1763990300000,
};

export const planV1 = `# Add a README

This project needs documentation.

1. Write the intro.
2. Add install steps.
3. Add a license section.
`;

export const planV2 = `# Add a README

This project needs documentation.

1. Write the intro.
2. Add install steps.
3. Add a license section (MIT).
4. Add a contributing section.
`;
