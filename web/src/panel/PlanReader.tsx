// El plan abierto en la pestaña Agent (estado W7): su última versión en
// markdown, de solo lectura. Comentar, editar y aprobar son de plan-review.md.
import { useEffect, useState, type ReactElement } from "react";
import { Markdown } from "../chat/Markdown.tsx";
import { hubRequest } from "../client/hub-request.ts";
import { Button } from "../kit/Button.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { planMeta, PlanStatusPill } from "../requests/PlanCard.tsx";
import { startsWithHeading } from "../requests/planText.ts";
import type { PlanReview } from "../requests/types.ts";

export function PlanReader({ plan, onBack }: { plan: PlanReview; onBack: () => void }): ReactElement {
  const version = plan.versions.at(-1)?.version ?? 1;
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setText(null);
    setFailed(false);
    hubRequest<{ text: string }>("plan.version", { planId: plan.id, version }).then(
      (v) => alive && setText(v.text),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [plan.id, version, attempt]);
  return (
    <div className="panel-plan" data-testid="plan_reader">
      <div className="panel-plan__head">
        <IconButton label="Back to Agent" testid="plan_back" size={32} onClick={onBack}>
          <Icon name="back" size={18} />
        </IconButton>
        <span className="panel-plan__title">Plan</span>
      </div>
      <div className="panel-plan__meta">
        <PlanStatusPill plan={plan} />
        <span>{planMeta(plan)}</span>
      </div>
      {failed ? (
        <div className="panel-error">
          <EmptyHint text="Couldn't load the plan." />
          <Button variant="secondary" testid="plan_retry" onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
        </div>
      ) : text === null ? (
        <EmptyHint text="Loading the plan…" />
      ) : (
        <Markdown text={startsWithHeading(text) ? text : `# ${plan.title}\n\n${text}`} cards={[]} />
      )}
    </div>
  );
}
