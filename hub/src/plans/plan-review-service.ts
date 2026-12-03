import { existsSync, readFileSync } from "node:fs";
import type { PlanComment, PlanReview, PlanVersion, PlanVersionMeta } from "../protocol/index.ts";
import type { HubBus } from "../hub-events.ts";
import type { PermissionAnswer, PermissionAsk } from "../runtime/agent-runtime.ts";
import type { PlanRepository } from "../store/plan-repository.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { PlanFiles } from "./plan-files.ts";
import { buildChangeRequest } from "./plan-feedback.ts";

/** La herramienta con la que un agente en plan mode presenta su plan (Claude Code). */
export const EXIT_PLAN_MODE = "ExitPlanMode";

/**
 * Puerto que usa RuntimeEventBridge: las herramientas que no son un permiso normal sino una revisión
 * de plan. La respuesta llega cuando el usuario aprueba o pide cambios.
 */
export interface PlanGate {
  handles(toolName: string): boolean;
  review(sessionId: string, personaId: string, ask: PermissionAsk, signal: AbortSignal): Promise<PermissionAnswer>;
}

export type PlanReviewDeps = {
  store: PlanRepository;
  files: PlanFiles;
  bus: HubBus;
  sessions: { get(id: string): { projectDir: string; title: string } | null };
  /** El plan se aprobó: el agente sale del modo plan y sigue con el trabajo. */
  onApproved?: (sessionId: string) => void;
  now?: () => number;
  newId?: () => string;
};

type Waiting = { input: Record<string, unknown>; resolve: (a: PermissionAnswer) => void; detach: () => void };

/** Versiones, comentarios y decisión de los planes (docs/decisions/0040). Un plan por sesión. */
export class PlanReviewService implements PlanGate {
  private readonly waiting = new Map<string, Waiting>();
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(private readonly d: PlanReviewDeps) {
    this.now = d.now ?? Date.now;
    this.newId = d.newId ?? (() => crypto.randomUUID());
  }

  handles(toolName: string): boolean {
    return toolName === EXIT_PLAN_MODE;
  }

  /** El agente presentó un plan: versión nueva y espera a que el usuario decida. */
  review(sessionId: string, personaId: string, ask: PermissionAsk, signal: AbortSignal): Promise<PermissionAnswer> {
    const plan = this.addVersion(sessionId, personaId, planText(ask.input), "agent");
    this.release(plan.id, { behavior: "deny", message: "A newer plan replaced this one." });
    return new Promise((resolve) => {
      const onAbort = () => this.expire(plan.id);
      const detach = () => signal.removeEventListener("abort", onAbort);
      this.waiting.set(plan.id, { input: ask.input, resolve, detach });
      this.update(plan.id, (p) => ({ ...p, status: "pending", awaiting: true }));
      if (signal.aborted) return this.expire(plan.id);
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  list(sessionId?: string): PlanReview[] {
    return this.d.store.list(sessionId);
  }

  version(planId: string, version: number): PlanVersion {
    const meta = this.get(planId).versions.find((v) => v.version === version);
    const text = meta && this.d.store.text(planId, version);
    if (!meta || text == null) throw new DomainError("not_found", `Plan "${planId}" has no version ${version}.`);
    return { ...meta, planId, text };
  }

  comment(planId: string, c: Pick<PlanComment, "version" | "block" | "quote" | "text">): PlanReview {
    if (!this.get(planId).versions.some((v) => v.version === c.version)) throw new DomainError("not_found", `Plan "${planId}" has no version ${c.version}.`);
    const comment: PlanComment = { id: this.newId(), ...c, text: c.text.trim(), createdAt: this.now(), sent: false };
    return this.update(planId, (p) => ({ ...p, comments: [...p.comments, comment] }));
  }

  deleteComment(planId: string, commentId: string): PlanReview {
    const plan = this.get(planId);
    if (!plan.comments.some((c) => c.id === commentId)) throw new DomainError("not_found", `Comment "${commentId}" not found.`);
    return this.update(planId, (p) => ({ ...p, comments: p.comments.filter((c) => c.id !== commentId) }));
  }

  /** Tu versión del plan pasa a ser la última; al aprobar, el agente sigue con ella. */
  edit(planId: string, text: string): PlanReview {
    const plan = this.get(planId);
    if (plan.status === "approved") throw new DomainError("invalid", "This plan was already approved.");
    return this.addVersion(plan.sessionId, plan.personaId, text, "user");
  }

  approve(planId: string): PlanReview {
    const plan = this.get(planId);
    const latest = plan.versions.at(-1)!;
    const w = this.waitingFor(planId);
    const updatedInput = latest.author === "user" ? { ...w.input, plan: this.d.store.text(planId, latest.version) ?? "" } : w.input;
    const next = this.update(planId, (p) => ({ ...p, status: "approved", awaiting: false }));
    this.release(planId, { behavior: "allow", updatedInput });
    this.d.onApproved?.(plan.sessionId);
    return next;
  }

  requestChanges(planId: string, message?: string): PlanReview {
    const plan = this.get(planId);
    this.waitingFor(planId);
    const latest = plan.versions.at(-1)!;
    const pending = plan.comments.filter((c) => !c.sent);
    const userEdit = latest.author === "user" ? { version: latest.version, text: this.d.store.text(planId, latest.version) ?? "" } : undefined;
    const feedback = buildChangeRequest({ comments: pending, message, userEdit });
    const next = this.update(planId, (p) => ({
      ...p,
      status: "changes_requested",
      awaiting: false,
      comments: p.comments.map((c) => (c.sent ? c : { ...c, sent: true })),
    }));
    this.release(planId, { behavior: "deny", message: feedback });
    return next;
  }

  /** Al detener una sesión, su plan deja de esperar. */
  expireForSession(sessionId: string): void {
    for (const p of this.d.store.list(sessionId)) this.expire(p.id);
  }

  /** Al arrancar el hub, nadie espera ya: los planes que esperaban quedan caducados. */
  expireStale(): void {
    for (const p of this.d.store.list()) {
      if (p.awaiting && !this.waiting.has(p.id)) this.update(p.id, (x) => ({ ...x, status: "expired", awaiting: false }));
    }
  }

  private addVersion(sessionId: string, personaId: string, text: string, author: PlanVersionMeta["author"]): PlanReview {
    const session = this.d.sessions.get(sessionId);
    const projectDir = session?.projectDir ?? "";
    const existing = this.d.store.forSession(sessionId);
    const now = this.now();
    const version = (existing?.versions.at(-1)?.version ?? 0) + 1;
    const plan: PlanReview = existing ?? {
      id: this.newId(),
      sessionId,
      personaId,
      projectDir,
      title: "",
      status: "pending",
      awaiting: false,
      versions: [],
      comments: [],
      createdAt: now,
      updatedAt: now,
    };
    const path = projectDir ? this.d.files.write(projectDir, sessionId, version, text) : null;
    this.d.store.saveVersion(plan.id, version, text);
    const next: PlanReview = {
      ...plan,
      title: planTitle(text) ?? (plan.title || session?.title || "Plan"),
      versions: [...plan.versions, { version, author, createdAt: now, path }],
      updatedAt: now,
    };
    this.d.store.save(next);
    this.d.bus.emit("plan.changed", next);
    return next;
  }

  private get(planId: string): PlanReview {
    const plan = this.d.store.get(planId);
    if (!plan) throw new DomainError("not_found", `Plan "${planId}" not found.`);
    return plan;
  }

  private waitingFor(planId: string): Waiting {
    const w = this.waiting.get(planId);
    if (!w) throw new DomainError("not_pending", "The agent is no longer waiting for this plan.");
    return w;
  }

  private update(planId: string, f: (p: PlanReview) => PlanReview): PlanReview {
    const next = { ...f(this.get(planId)), updatedAt: this.now() };
    this.d.store.save(next);
    this.d.bus.emit("plan.changed", next);
    return next;
  }

  private release(planId: string, answer: PermissionAnswer): void {
    const w = this.waiting.get(planId);
    if (!w) return;
    this.waiting.delete(planId);
    w.detach();
    w.resolve(answer);
  }

  private expire(planId: string): void {
    if (!this.waiting.has(planId)) return;
    this.release(planId, { behavior: "deny", message: "The plan review expired." });
    this.update(planId, (p) => ({ ...p, status: "expired", awaiting: false }));
  }
}

/** El texto del plan: `plan` en la entrada (lo que manda el CLI) o, si no, el archivo `planFilePath`. */
function planText(input: Record<string, unknown>): string {
  if (typeof input.plan === "string" && input.plan.trim()) return input.plan;
  const file = input.planFilePath;
  if (typeof file === "string" && existsSync(file)) return readFileSync(file, "utf8");
  return "_The agent did not include the plan text._";
}

/** El primer encabezado del markdown, si lo hay. */
function planTitle(text: string): string | undefined {
  const m = /^#{1,3}\s+(.+?)\s*#*\s*$/m.exec(text);
  return m?.[1]?.slice(0, 120);
}
