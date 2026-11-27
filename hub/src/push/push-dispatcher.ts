import type { Card, PermissionRequest, PlanReview, QuestionSet, Verdict } from "../protocol/index.ts";
import type { HubBus } from "../hub-events.ts";
import type { ActionSigner } from "./action-signer.ts";
import type { PushMessage, PushNotifier } from "./push-notifier.ts";
import { PERMISSION_ACTION_PATH } from "./permission-action-route.ts";

export type PushDetail = "minimal" | "full";

/** El push tiene efectos (HTTP): se entrega después de la transición que lo originó. */
const DEFERRED = { deferred: true };

export type PushDispatcherDeps = {
  bus: HubBus;
  notifier: PushNotifier;
  signer: ActionSigner;
  isAppInForeground: () => boolean;
  personaName: (personaId: string) => string;
  sessionTitle: (sessionId: string) => string;
  /** URL del hub accesible desde el teléfono (p. ej. la IP de Tailscale). */
  hubUrl: string;
  /** minimal: sin comandos ni rutas en la notificación, y sin botón Aprobar. full: con detalle y Aprobar. */
  detail: PushDetail;
};

/**
 * Decide qué eventos del hub merecen una notificación push y la compone.
 * Notifica: permisos pendientes, planes y preguntas que esperan tu respuesta, sesiones con error,
 * veredictos nuevos y avisos. Lo que espera respuesta se retira al responder desde la app.
 */
export class PushDispatcher {
  private readonly notifiedPermissions = new Set<string>();
  /** sequenceId de los planes y sets de preguntas notificados mientras esperan. */
  private readonly waiting = new Set<string>();

  constructor(private readonly d: PushDispatcherDeps) {}

  start(): () => void {
    const offs = [
      this.d.bus.on("permission.requested", (r) => this.onPermission(r), DEFERRED),
      this.d.bus.on("permission.resolved", ({ requestId }) => this.onPermissionResolved(requestId), DEFERRED),
      this.d.bus.on("session.status", ({ sessionId, state }) => {
        if (state === "error") this.push({ title: "Session error", message: this.d.sessionTitle(sessionId), priority: 4, tags: ["warning"], actions: [], click: deepLink("session", sessionId) });
      }, DEFERRED),
      this.d.bus.on("plan.changed", (plan) => this.onPlan(plan), DEFERRED),
      this.d.bus.on("questions.changed", (set) => this.onQuestions(set), DEFERRED),
      this.d.bus.on("verdict.submitted", ({ card, verdict }) => this.onVerdict(card, verdict), DEFERRED),
      this.d.bus.on("notice", (n) => {
        if (n.level !== "info") this.push({ title: "Potion", message: n.message, priority: 3, tags: [n.level === "error" ? "rotating_light" : "warning"], actions: [] });
      }, DEFERRED),
    ];
    return () => offs.forEach((off) => off());
  }

  private onPermission(r: PermissionRequest): void {
    if (this.d.isAppInForeground()) return;
    const full = this.d.detail === "full";
    const allowButton = full && !r.defaultToNo;
    const actions: PushMessage["actions"] = [
      ...(allowButton ? [this.decisionAction(r.requestId, "allow", "Allow")] : []),
      this.decisionAction(r.requestId, "deny", "Deny"),
    ];
    const where = this.d.sessionTitle(r.sessionId);
    this.notifiedPermissions.add(r.requestId);
    this.push({
      title: `${this.d.personaName(r.personaId)} asks for permission`,
      message: full ? `${r.inputSummary}\n${where}` : `${r.toolName} · ${where}. Open Potion to see the details.`,
      priority: r.defaultToNo ? 5 : 4,
      tags: [r.defaultToNo ? "warning" : "lock"],
      actions,
      click: deepLink("session", r.sessionId),
      sequenceId: r.requestId,
    });
  }

  private onPermissionResolved(requestId: string): void {
    if (!this.notifiedPermissions.delete(requestId)) return;
    this.d.notifier.retract(requestId).catch((err) => console.warn("[push] no pude retirar la notificación", err));
  }

  /** Un aviso por cada vez que el agente se queda esperando el plan (v1, y otra vez tras pedir cambios). */
  private onPlan(plan: PlanReview): void {
    const where = this.d.sessionTitle(plan.sessionId);
    this.whileWaiting(`plan-${plan.id}`, plan.status === "pending" && plan.awaiting, () => ({
      title: `${this.d.personaName(plan.personaId)} has a plan for you`,
      message: this.d.detail === "full" ? `${plan.title}\n${where}` : `${where}. Open Potion to review it.`,
      priority: 4,
      tags: ["memo"],
      actions: [],
      click: deepLink("session", plan.sessionId),
    }));
  }

  private onQuestions(set: QuestionSet): void {
    const where = this.d.sessionTitle(set.sessionId);
    const n = set.questions.length;
    this.whileWaiting(`questions-${set.id}`, set.status === "pending", () => ({
      title: `${this.d.personaName(set.personaId)} has ${n === 1 ? "a question" : `${n} questions`} for you`,
      message: this.d.detail === "full" && set.title ? `${set.title}\n${where}` : `${where}. Open Potion to answer.`,
      priority: 4,
      tags: ["question"],
      actions: [],
      click: deepLink("session", set.sessionId),
    }));
  }

  /** Avisa al pasar a esperar y retira el aviso al dejar de esperar. */
  private whileWaiting(sequenceId: string, isWaiting: boolean, message: () => Omit<PushMessage, "sequenceId">): void {
    if (isWaiting && !this.waiting.has(sequenceId)) {
      if (this.d.isAppInForeground()) return;
      this.waiting.add(sequenceId);
      this.push({ ...message(), sequenceId });
    } else if (!isWaiting && this.waiting.delete(sequenceId)) {
      this.d.notifier.retract(sequenceId).catch((err) => console.warn("[push] no pude retirar la notificación", err));
    }
  }

  private onVerdict(card: Card, last: Verdict): void {
    const icon = { PASS: "white_check_mark", FAIL: "x", BLOCKED: "no_entry" }[last.verdict];
    this.push({
      title: `${last.verdict} · ${card.title}`,
      message: this.d.detail === "full" ? last.reason : "There's a new verdict on the board.",
      priority: last.verdict === "PASS" ? 3 : 4,
      tags: [icon],
      actions: [],
      click: deepLink("card", card.id),
    });
  }

  private decisionAction(requestId: string, decision: "allow" | "deny", label: string): PushMessage["actions"][number] {
    const sig = this.d.signer.sign({ requestId, decision });
    return {
      kind: "http",
      label,
      url: `${this.d.hubUrl.replace(/\/+$/, "")}${PERMISSION_ACTION_PATH}`,
      body: JSON.stringify({ requestId, decision, sig }),
      clear: true,
    };
  }

  private push(message: PushMessage): void {
    if (this.d.isAppInForeground()) return;
    this.d.notifier.send(message).catch((err) => console.warn("[push] no pude enviar la notificación", err));
  }
}

const deepLink = (kind: "session" | "card", id: string) => `potion://${kind}/${encodeURIComponent(id)}`;
