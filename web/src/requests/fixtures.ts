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
  title: "Clarify: push notifications",
  subtitle: "Pick one option per question. The recommended one is marked; leave a note if you want something else.",
  status: "pending",
  createdAt: 1764000000000,
  resolvedAt: null,
  answers: null,
  questions: [
    {
      id: "Q1",
      group: "A. Scope",
      title: "Are notifications only for permissions, or for everything waiting on you?",
      key: true,
      context: "Today only `push-dispatcher.ts` notifies for permissions (`permission.requested`).",
      options: [
        { id: "a", text: "Everything waiting on you", detail: "Permissions, questions and cards in review.", recommended: true },
        { id: "b", text: "Permissions only" },
      ],
    },
    {
      id: "Q2",
      group: "A. Scope",
      title: "Which platforms are in the first version?",
      multiple: true,
      options: [
        { id: "a", text: "Android", recommended: true },
        { id: "b", text: "Desktop (GPUI)" },
        { id: "c", text: "Web" },
      ],
    },
    {
      id: "Q3",
      group: "A. Scope",
      title: "Where is the ntfy account used by the hub?",
      options: [],
    },
    {
      id: "Q7",
      group: "C. Already decided",
      title: "Do we use ntfy or FCM?",
      options: [],
      decided: "Decided on 2026-11-20: ntfy (docs/decisions/0005).",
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
    Q2: { options: ["a", "b"], note: "Desktop first" },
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
