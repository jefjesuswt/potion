import type { Database } from "bun:sqlite";
import type { HubBus } from "../hub-events.ts";
import type { SessionStatus } from "../sessions/session-status.ts";
import type { SessionRepository } from "../store/session-repository.ts";
import { PlanRepository } from "../store/plan-repository.ts";
import { DiskPlanFiles, type PlanFiles } from "./plan-files.ts";
import { PlanReviewService } from "./plan-review-service.ts";

/**
 * Crea la revisión de planes y la engancha al hub: caduca lo que esperaba antes del arranque y al parar una
 * sesión, y al aprobar un plan la sesión sale del modo plan (el agente ya edita: #45).
 */
export function startPlanReviews(
  db: Database,
  bus: HubBus,
  sessions: Pick<SessionRepository, "get">,
  status: Pick<SessionStatus, "settings">,
  files: PlanFiles = new DiskPlanFiles(),
): PlanReviewService {
  const onApproved = (sessionId: string) => {
    const s = sessions.get(sessionId);
    if (s?.permissionMode === "plan") status.settings(sessionId, { model: s.model, effort: s.effort, permissionMode: "default" });
  };
  const plans = new PlanReviewService({ store: new PlanRepository(db), files, bus, sessions, onApproved });
  plans.expireStale();
  bus.on("session.status", ({ sessionId, state }) => state === "stopped" && plans.expireForSession(sessionId));
  return plans;
}
