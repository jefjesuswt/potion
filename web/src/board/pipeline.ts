// Lógica pura del tablero (puertos de FeedbackLoop.kt / BoardModel.kt):
// pasos del pipeline, reintentos, actividad del paso, «te necesita»,
// visibilidad de «Message the worker», pestañas y conteo de archivado.
// Sin React: lo cubre pipeline.test.ts con `bun test`.
import { isLive, STATUS_LABEL, type Card, type PersonaSummary, type SessionSummary } from "./types.ts";

export type StepState = "done" | "current" | "failed" | "todo";
export type PipeNode = "Build" | "Gates" | "Review" | "Done";
export interface PipeStep {
  node: PipeNode;
  state: StepState;
}

/** Dónde está la tarjeta en su pipeline (FeedbackLoop.pipelineSteps). */
export function pipelineSteps(card: Card): PipeStep[] {
  const after = card.status === "review" || card.status === "verified" || card.status === "done";
  const last = card.verdicts.length > 0 ? card.verdicts[card.verdicts.length - 1]!.verdict : null;
  const gates: StepState =
    card.gateRun == null
      ? after
        ? "done"
        : "todo"
      : card.gateRun.status === "running"
        ? "current"
        : card.gateRun.status === "failed"
          ? "failed"
          : "done";
  const build: StepState =
    card.status === "blocked"
      ? "failed"
      : card.status === "backlog" || card.status === "ready"
        ? "todo"
        : after || gates === "done"
          ? "done"
          : "current";
  const review: StepState =
    card.status === "verified" || card.status === "done" || last === "PASS"
      ? "done"
      : last != null
        ? "failed"
        : card.status === "review"
          ? "current"
          : "todo";
  const done: StepState = card.status === "done" ? "done" : "todo";
  return [
    { node: "Build", state: build },
    { node: "Gates", state: gates },
    { node: "Review", state: review },
    { node: "Done", state: done },
  ];
}

/** Reintentos: gateFailures más FAILs desde el último PASS (FeedbackLoop.retries). */
export function retries(card: Card): number {
  let sincePass = 0;
  for (let i = card.verdicts.length - 1; i >= 0; i--) {
    const v = card.verdicts[i]!;
    if (v.verdict === "PASS") break;
    if (v.verdict === "FAIL") sincePass++;
  }
  return (card.gateFailures ?? 0) + sincePass;
}

export type RetryLevel = "none" | "warn" | "alert";

/** Ámbar desde 1, rojo desde 3 (mismo umbral que pausa los gates de turno). */
export function retryLevel(n: number): RetryLevel {
  if (n >= 3) return "alert";
  if (n >= 1) return "warn";
  return "none";
}

export type StepActivity = "Running" | "Waiting" | "Ready" | "Passed" | "Failed" | "Idle";

/** Actividad del paso actual (FeedbackLoop.stepActivity, decisión 0043). */
export function stepActivity(
  card: Card,
  step: PipeStep,
  sessions: SessionSummary[],
  prevStates: StepState[] | null,
): StepActivity {
  if (step.state === "todo" || (step.state === "done" && !justChanged(step, prevStates))) {
    if (step.state === "todo") return "Idle";
    return "Idle";
  }
  if (step.state === "failed") return justChanged(step, prevStates) ? "Failed" : "Idle";
  if (step.state === "done") return "Passed";
  // current
  const owner = sessions.find((s) => s.id === card.ownerSessionId);
  const ownerRunning = owner != null && (owner.state === "running" || owner.state === "starting");
  if (step.node === "Build") {
    if (ownerRunning) return "Running";
    if (card.status === "ready") return "Ready";
    return "Waiting";
  }
  if (step.node === "Gates") return card.gateRun?.status === "running" ? "Running" : "Waiting";
  if (step.node === "Review") {
    if (card.status === "blocked") return "Waiting";
    return ownerRunning ? "Running" : "Waiting";
  }
  return "Idle";
}

function justChanged(step: PipeStep, prev: StepState[] | null): boolean {
  if (prev == null) return false;
  const idx = ["Build", "Gates", "Review", "Done"].indexOf(step.node);
  return prev[idx] !== step.state;
}

export type NeedsYou = "confirm" | "permission" | "question" | null;

/** La tarjeta te necesita: contorno + pastilla card_needs_you (pipeline.md 13). */
export function needsYou(
  card: Card,
  sessions: SessionSummary[],
  pendingPermissionSessionIds: string[] = [],
  pendingQuestionSessionIds: string[] = [],
): NeedsYou {
  const ids = new Set<string>();
  if (card.ownerSessionId) ids.add(card.ownerSessionId);
  for (const s of sessions) {
    if (s.id === card.ownerSessionId) ids.add(s.id);
  }
  for (const id of pendingPermissionSessionIds) if (ids.has(id)) return "permission";
  for (const id of pendingQuestionSessionIds) if (ids.has(id)) return "question";
  if (card.status === "verified") return "confirm";
  if (canDirectDone(card)) return "confirm";
  return null;
}

/** Review → done directo: último PASS de otra sesión con evidencia (hub canDirectDone). */
export function canDirectDone(card: Card): boolean {
  if (card.status !== "review") return false;
  if (card.verdicts.length === 0) return false;
  const last = card.verdicts[card.verdicts.length - 1]!;
  if (last.verdict !== "PASS") return false;
  if (last.by.kind === "session" && last.by.sessionId === card.ownerSessionId) return false;
  return last.evidenceIds.length > 0;
}

/** «Mark done»: verificada, o en review con PASS independiente (pipeline.md 8). */
export function canMarkDone(card: Card): boolean {
  if (card.status === "verified") return true;
  return canDirectDone(card);
}

/** Revisores elegibles (gpui board_helpers.reviewers): revisor/verificador, si no cualquiera no coordinador. */
export function reviewers(personas: PersonaSummary[]): PersonaSummary[] {
  const spec = personas.filter((p) => p.role === "revisor" || p.role === "verificador");
  if (spec.length > 0) return spec;
  return personas.filter((p) => p.role !== "coordinador");
}

/** Asignables (detail_actions.rs): cualquiera no coordinador. */
export function assignable(personas: PersonaSummary[]): PersonaSummary[] {
  return personas.filter((p) => p.role !== "coordinador");
}

/** «Message the worker»: detalle en curso con owner y sesión viva (steer mapa). */
export function steerTarget(card: Card, sessions: SessionSummary[]): SessionSummary | null {
  if (card.status !== "in_progress") return null;
  const owner = card.ownerSessionId;
  if (!owner) return null;
  const s = sessions.find((x) => x.id === owner);
  return s && isLive(s.state) ? s : null;
}

export type BoardTab = "live" | "backlog" | "closed";

/** Vista viva / backlog aparte / cerradas (pipeline.md 55). La verified con
 * confirm sale en live ADEMÁS de en closed: eso lo suma el Board (S1). */
export function tabOf(card: Card, _need: NeedsYou): BoardTab {
  if (card.status === "in_progress" || card.status === "review") return "live";
  if (card.status === "backlog" || card.status === "ready") return "backlog";
  return "closed";
}

export interface ArchiveCount {
  archivable: Card[];
  skipped: Array<{ card: Card; reason: string }>;
}

/** «Archivar terminadas»: done + verified con PASS ajeno (se confirma en el lote).
 * Sin campo pr_merged en el hub, todas las done entran (archivo-de-tarjetas.md). */
export function archiveDoneCount(cards: Card[]): ArchiveCount {
  const archivable: Card[] = [];
  const skipped: Array<{ card: Card; reason: string }> = [];
  for (const c of cards) {
    if (c.status === "done") {
      archivable.push(c);
      continue;
    }
    if (c.status === "verified") {
      const pass = c.verdicts.some(
        (v) => v.verdict === "PASS" && !(v.by.kind === "session" && v.by.sessionId === c.ownerSessionId),
      );
      if (pass) {
        archivable.push(c);
      } else {
        skipped.push({ card: c, reason: "needs a PASS review first" });
      }
    }
  }
  return { archivable, skipped };
}

/** Tooltip del paso (pipeline.md 11). */
export function stepTip(node: PipeNode, card: Card): string {
  const failed = card.gateFailures ?? 0;
  switch (node) {
    case "Build":
      return card.status === "in_progress" ? "Build · in progress" : `Build · ${STATUS_LABEL[card.status]}`;
    case "Gates":
      if (card.gateRun == null) return "Gates · pending";
      if (card.gateRun.status === "failed") {
        const name = card.gateRun.steps.find((s) => s.status === "failed")?.name ?? "gate";
        return `Gates · ${failed} failed · ✕ ${name}`;
      }
      if (card.gateRun.status === "running") return "Gates · running";
      return "Gates · passed";
    case "Review":
      return card.status === "review" ? "Review · waiting for a reviewer" : `Review · ${STATUS_LABEL[card.status]}`;
    case "Done":
      return card.status === "done" ? "Done · done" : "Done · pending";
  }
}

/** Resumen de gates en la tarjeta: "Gates n/total…" / "✕ <gate>" (gates.md). */
export function gateSummary(card: Card): string | null {
  const run = card.gateRun;
  if (!run) return null;
  const total = run.steps.length;
  const passed = run.steps.filter((s) => s.status === "passed").length;
  // Como Compose (GateRunView.gateSummary): los gates de turno lo dicen delante.
  const turn = run.stage === "turn" ? "Turn · " : "";
  if (run.status === "running") return `${turn}Gates ${passed}/${total}…`;
  if (run.status === "passed") return `${turn}Gates ${passed}/${total} ✓`;
  const failed = run.steps.find((s) => s.status === "failed")?.name ?? "gate";
  const fails = card.gateFailures ?? 0;
  return turn + (fails > 1 ? `✕ ${failed} · ${fails}× in a row` : `✕ ${failed}`);
}

/** Duración legible de un paso de gate (gates.md: gateDuration). */
export function gateDuration(ms?: number): string {
  if (ms == null) return "";
  if (ms < 1000) return `${ms}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(s < 10 ? 1 : 0)}s`;
  return `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;
}
