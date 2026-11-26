import type { PlanReviewService } from "../plans/plan-review-service.ts";
import { humanOnly } from "./handlers.ts";
import type { HandlerMap } from "./router.ts";

/** Revisión de planes (docs/decisions/0040). Comentar, editar y decidir es cosa del humano. */
export const planHandlers = (plans: PlanReviewService): HandlerMap => ({
  "plans.list": ({ sessionId }) => plans.list(sessionId),
  "plan.version": ({ planId, version }) => plans.version(planId, version),
  "plan.comment": ({ planId, ...c }, ctx) => (humanOnly(ctx), plans.comment(planId, c)),
  "plan.comment.delete": ({ planId, commentId }, ctx) => (humanOnly(ctx), plans.deleteComment(planId, commentId)),
  "plan.edit": ({ planId, text }, ctx) => (humanOnly(ctx), plans.edit(planId, text)),
  "plan.approve": ({ planId }, ctx) => (humanOnly(ctx), plans.approve(planId)),
  "plan.requestChanges": ({ planId, message }, ctx) => (humanOnly(ctx), plans.requestChanges(planId, message)),
});
