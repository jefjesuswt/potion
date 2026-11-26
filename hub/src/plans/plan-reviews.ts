import type { Database } from "bun:sqlite";
import type { HubBus } from "../hub-events.ts";
import { PlanRepository } from "../store/plan-repository.ts";
import { DiskPlanFiles, type PlanFiles } from "./plan-files.ts";
import { PlanReviewService, type PlanReviewDeps } from "./plan-review-service.ts";

/** Crea la revisión de planes y la engancha al hub: caduca lo que esperaba antes del arranque y al parar una sesión. */
export function startPlanReviews(db: Database, bus: HubBus, sessions: PlanReviewDeps["sessions"], files: PlanFiles = new DiskPlanFiles()): PlanReviewService {
  const plans = new PlanReviewService({ store: new PlanRepository(db), files, bus, sessions });
  plans.expireStale();
  bus.on("session.status", ({ sessionId, state }) => state === "stopped" && plans.expireForSession(sessionId));
  return plans;
}
