// Tarjeta del plan en el chat (plan-review.md estado 1/M1) sobre RequestCard:
// qué pasa con el plan («Plan ready for review», v1 · 0 comments) y
// «Review plan» a la derecha. La sección Agent (`agent_plan_row`) y el
// documento (`plan_doc`) viven en PlanDoc.tsx.
import type { ReactElement } from "react";
import { RequestCard } from "../kit/RequestCard.tsx";
import { Button } from "../kit/Button.tsx";
import { Chip } from "../kit/Chip.tsx";
import type { PlanReview } from "./types.ts";

export function planStatusText(p: PlanReview): string {
  if (p.status === "pending") return p.awaiting ? "Waiting for your review" : "Not waiting";
  if (p.status === "changes_requested") return "Agent is revising…";
  if (p.status === "approved") return "Approved";
  return "Expired";
}

export function planCardTitle(p: PlanReview): string {
  if (p.status === "pending") return "Plan ready for review";
  if (p.status === "changes_requested") return "Changes requested";
  if (p.status === "approved") return "Plan approved";
  return "Plan review expired";
}

export function planTone(p: PlanReview): "warn" | "info" | "ok" | "neutral" {
  if (p.status === "pending") return "warn";
  if (p.status === "changes_requested") return "info";
  if (p.status === "approved") return "ok";
  return "neutral";
}

export function planMeta(p: PlanReview): string {
  const v = p.versions[p.versions.length - 1]?.version ?? 1;
  return `v${v} · ${p.comments.length} ${p.comments.length === 1 ? "comment" : "comments"}`;
}

const TITLE_CLASS: Record<ReturnType<typeof planTone>, string> = {
  warn: "kit-requestcard--title-warn",
  info: "kit-requestcard--title-info",
  ok: "kit-requestcard--title-ok",
  neutral: "kit-requestcard--title-muted",
};

export function PlanStatusPill({ plan }: { plan: PlanReview }): ReactElement {
  return <Chip text={planStatusText(plan)} tone={planTone(plan)} testid="plan_status" />;
}

export function PlanCard({
  plan,
  onOpen,
}: {
  plan: PlanReview;
  onOpen: () => void;
}): ReactElement {
  return (
    <RequestCard
      title={planCardTitle(plan)}
      waiting={plan.awaiting}
      titleClass={TITLE_CLASS[planTone(plan)]}
      testid="plan_card"
      leading={
        <span aria-hidden className={`kit-requestcard--icon ${TITLE_CLASS[planTone(plan)]}`}>
          🗺
        </span>
      }
      subtitle={
        <>
          <div className="kit-requestcard--subtitle">{plan.title}</div>
          <div className="kit-requestcard--subtitle kit-requestcard--muted">{planMeta(plan)}</div>
        </>
      }
      actions={
        <Button variant={plan.awaiting ? "primary" : "secondary"} onClick={onOpen}>
          Review plan
        </Button>
      }
    />
  );
}
