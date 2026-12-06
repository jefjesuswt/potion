import type { Card, PermissionRequest, PlanReview, QuestionSet, Verdict } from "../protocol/index.ts";
import type { PushAction, PushPayload } from "../protocol/push.ts";
import type { HubBus } from "../hub-events.ts";
import type { ActionSigner } from "./action-signer.ts";
import type { PushNotifier } from "./push-notifier.ts";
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
  /** personaId de la sesión (para el «Kai finished» del turno). */
  sessionPersona?: (sessionId: string) => string | undefined;
  sessionTitle: (sessionId: string) => string;
  /** URL del hub accesible desde el teléfono (p. ej. la IP de Tailscale). */
  hubUrl: string;
  /** minimal: sin comandos ni rutas en la notificación, y sin botón Aprobar. full: con detalle y Aprobar. */
  detail: PushDetail;
};

/**
 * Decide qué eventos del hub merecen una notificación push y la compone (0052 §3).
 * Notifica: permisos pendientes, planes y preguntas que esperan tu respuesta, fin de
 * turno, sesiones con error, veredictos nuevos y avisos. Lo que espera respuesta se
 * retira al responder desde la app. Solo llega si ninguna app está en primer plano;
 * el `WebSocketNotifier` la dirige además solo a Android en segundo plano.
 */
export class PushDispatcher {
  private readonly notifiedPermissions = new Set<string>();
  /** tag de los planes y sets de preguntas notificados mientras esperan. */
  private readonly waiting = new Set<string>();

  constructor(private readonly d: PushDispatcherDeps) {}

  start(): () => void {
    const offs = [
      this.d.bus.on("permission.requested", (r) => this.onPermission(r), DEFERRED),
      this.d.bus.on("permission.resolved", ({ requestId }) => this.onPermissionResolved(requestId), DEFERRED),
      this.d.bus.on("session.status", ({ sessionId, state }) => {
        if (state === "error")
          this.push({
            v: 1,
            kind: "error",
            title: "Session error",
            body: this.d.sessionTitle(sessionId),
            tag: `error:${sessionId}:${Date.now()}`,
            sessionId,
            priority: 4,
            tags: ["warning"],
            actions: [],
          });
      }, DEFERRED),
      this.d.bus.on("session.turn_ended", ({ sessionId, outcome, lastText }) => this.onTurnEnded(sessionId, outcome, lastText), DEFERRED),
      this.d.bus.on("plan.changed", (plan) => this.onPlan(plan), DEFERRED),
      this.d.bus.on("questions.changed", (set) => this.onQuestions(set), DEFERRED),
      this.d.bus.on("verdict.submitted", ({ card, verdict }) => this.onVerdict(card, verdict), DEFERRED),
      this.d.bus.on("notice", (n) => {
        if (n.level !== "info")
          this.push({
            v: 1,
            kind: "notice",
            title: "Potion",
            body: n.message,
            tag: `notice:${Date.now()}`,
            priority: 3,
            tags: [n.level === "error" ? "rotating_light" : "warning"],
            actions: [],
          });
      }, DEFERRED),
    ];
    return () => offs.forEach((off) => off());
  }

  private onPermission(r: PermissionRequest): void {
    if (this.d.isAppInForeground()) return;
    const full = this.d.detail === "full";
    const allowButton = full && !r.defaultToNo;
    const actions: PushAction[] = [
      ...(allowButton ? [this.decisionAction(r.requestId, "allow", "Allow")] : []),
      this.decisionAction(r.requestId, "deny", "Deny"),
    ];
    const where = this.d.sessionTitle(r.sessionId);
    this.notifiedPermissions.add(r.requestId);
    this.push({
      v: 1,
      kind: "permission",
      title: `${this.d.personaName(r.personaId)} asks for permission`,
      body: full ? `${r.inputSummary}\n${where}` : `${r.toolName} · ${where}. Open Potion to see the details.`,
      tag: r.requestId,
      sessionId: r.sessionId,
      priority: r.defaultToNo ? 5 : 4,
      tags: [r.defaultToNo ? "warning" : "lock"],
      actions,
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
      v: 1 as const,
      kind: "plan" as const,
      title: `${this.d.personaName(plan.personaId)} has a plan for you`,
      body: this.d.detail === "full" ? `${plan.title}\n${where}` : `${where}. Open Potion to review it.`,
      sessionId: plan.sessionId,
      priority: 4 as const,
      tags: ["memo"],
      actions: [],
    }));
  }

  private onQuestions(set: QuestionSet): void {
    const where = this.d.sessionTitle(set.sessionId);
    const n = set.questions.length;
    this.whileWaiting(`questions-${set.id}`, set.status === "pending", () => ({
      v: 1 as const,
      kind: "question" as const,
      title: `${this.d.personaName(set.personaId)} has ${n === 1 ? "a question" : `${n} questions`} for you`,
      body: this.d.detail === "full" && set.title ? `${set.title}\n${where}` : `${where}. Open Potion to answer.`,
      sessionId: set.sessionId,
      priority: 4 as const,
      tags: ["question"],
      actions: [],
    }));
  }

  /** El agente terminó su turno (0052 §4): un aviso por sesión, el nuevo sustituye al anterior. */
  private onTurnEnded(sessionId: string, outcome: "success" | "error" | "interrupted", lastText: string): void {
    if (outcome !== "success") return;
    if (this.d.isAppInForeground()) return;
    const personaId = this.d.sessionPersona?.(sessionId);
    const who = personaId ? this.d.personaName(personaId) : "Your agent";
    const trimmed = lastText.trim();
    this.push({
      v: 1,
      kind: "turn",
      title: `${who} finished`,
      body: this.d.detail === "full" && trimmed ? trimmed.slice(0, 500) : "Open Potion to read it.",
      tag: `turn:${sessionId}`,
      sessionId,
      priority: 3,
      tags: ["speech_balloon"],
      actions: [],
    });
  }

  /** Avisa al pasar a esperar y retira el aviso al dejar de esperar. */
  private whileWaiting(tag: string, isWaiting: boolean, message: () => Omit<PushPayload, "tag">): void {
    if (isWaiting && !this.waiting.has(tag)) {
      if (this.d.isAppInForeground()) return;
      this.waiting.add(tag);
      this.push({ ...message(), tag });
    } else if (!isWaiting && this.waiting.delete(tag)) {
      this.d.notifier.retract(tag).catch((err) => console.warn("[push] no pude retirar la notificación", err));
    }
  }

  private onVerdict(card: Card, last: Verdict): void {
    const icon = { PASS: "white_check_mark", FAIL: "x", BLOCKED: "no_entry" }[last.verdict];
    this.push({
      v: 1,
      kind: "verdict",
      title: `${last.verdict} · ${card.title}`,
      body: this.d.detail === "full" ? last.reason : "There's a new verdict on the board.",
      tag: `verdict:${last.id}`,
      cardId: card.id,
      priority: last.verdict === "PASS" ? 3 : 4,
      tags: [icon],
      actions: [],
    });
  }

  private decisionAction(requestId: string, decision: "allow" | "deny", label: string): PushAction {
    const sig = this.d.signer.sign({ requestId, decision });
    return {
      kind: "http",
      label,
      url: `${this.d.hubUrl.replace(/\/+$/, "")}${PERMISSION_ACTION_PATH}`,
      body: JSON.stringify({ requestId, decision, sig }),
      clear: true,
    };
  }

  private push(message: PushPayload): void {
    if (this.d.isAppInForeground()) return;
    this.d.notifier.send(message).catch((err) => console.warn("[push] no pude enviar la notificación", err));
  }
}
