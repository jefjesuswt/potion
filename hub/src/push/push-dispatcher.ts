import type { Card, PermissionRequest } from "../protocol/index.ts";
import type { HubBus } from "../hub-events.ts";
import type { ActionSigner } from "./action-signer.ts";
import type { PushMessage, PushNotifier } from "./push-notifier.ts";
import { PERMISSION_ACTION_PATH } from "./permission-action-route.ts";

export type PushDetail = "minimal" | "full";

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

/** Margen para distinguir un veredicto recién dado de uno antiguo que viaja en otra actualización. */
const FRESH_VERDICT_MS = 2_000;

/**
 * Decide qué eventos del hub merecen una notificación push y la compone.
 * Notifica: permisos pendientes, sesiones con error, veredictos nuevos y avisos.
 */
export class PushDispatcher {
  private readonly notifiedPermissions = new Set<string>();
  private readonly lastVerdictByCard = new Map<string, string>();

  constructor(private readonly d: PushDispatcherDeps) {}

  start(): () => void {
    const offs = [
      this.d.bus.on("permission.requested", (r) => this.onPermission(r)),
      this.d.bus.on("permission.resolved", ({ requestId }) => this.onPermissionResolved(requestId)),
      this.d.bus.on("session.status", ({ sessionId, state }) => {
        if (state === "error") this.push({ title: "Sesión con error", message: this.d.sessionTitle(sessionId), priority: 4, tags: ["warning"], actions: [], click: deepLink("session", sessionId) });
      }),
      this.d.bus.on("board.changed", (card) => this.onCard(card)),
      this.d.bus.on("notice", (n) => {
        if (n.level !== "info") this.push({ title: "Potion", message: n.message, priority: 3, tags: [n.level === "error" ? "rotating_light" : "warning"], actions: [] });
      }),
    ];
    return () => offs.forEach((off) => off());
  }

  private onPermission(r: PermissionRequest): void {
    if (this.d.isAppInForeground()) return;
    const full = this.d.detail === "full";
    const allowButton = full && !r.defaultToNo;
    const actions: PushMessage["actions"] = [
      ...(allowButton ? [this.decisionAction(r.requestId, "allow", "Aprobar")] : []),
      this.decisionAction(r.requestId, "deny", "Denegar"),
    ];
    const where = this.d.sessionTitle(r.sessionId);
    this.notifiedPermissions.add(r.requestId);
    this.push({
      title: `${this.d.personaName(r.personaId)} pide permiso`,
      message: full ? `${r.inputSummary}\n${where}` : `${r.toolName} · ${where}. Ábrelo en Potion para ver el detalle.`,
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

  private onCard(card: Card): void {
    const last = card.verdicts.at(-1);
    if (!last || this.lastVerdictByCard.get(card.id) === last.id) return;
    this.lastVerdictByCard.set(card.id, last.id);
    if (Math.abs(card.updatedAt - last.createdAt) > FRESH_VERDICT_MS) return;
    const icon = { PASS: "white_check_mark", FAIL: "x", BLOCKED: "no_entry" }[last.verdict];
    this.push({
      title: `${last.verdict} · ${card.title}`,
      message: this.d.detail === "full" ? last.reason : "Hay un veredicto nuevo en el tablero.",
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
