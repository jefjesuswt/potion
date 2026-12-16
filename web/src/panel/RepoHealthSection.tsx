// Salud del repo (RepoHealthSection.kt, salud-del-repo.md): qué tiene para
// verificarse solo y, si falta algo, «Harden repo» lo encarga en el Backlog.
import { useState, type ReactElement } from "react";
import { hardenRepoCard, type HealthCheck, type NewCard, type RepoHealth } from "../board/harnessCards.ts";
import { hubRequest } from "../client/hub-request.ts";
import { Button } from "../kit/Button.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { Icon } from "../kit/Icon.tsx";
import { Toast } from "../kit/Toast.tsx";
import { PanelError, PanelSection } from "./PanelSection.tsx";
import type { HubLoad } from "./useHubLoad.ts";

export function RepoHealthSection({ health }: { health: HubLoad<RepoHealth> }): ReactElement {
  const h = health.value;
  const card = h && hardenRepoCard(h);
  return (
    <PanelSection title="Repo health" trailing={h ? `${h.checks.filter((c) => c.ok).length}/${h.checks.length}` : undefined}>
      {h ? (
        <div className="panel-health" data-testid="repo_health">
          {h.checks.map((c) => <CheckRow key={c.id} check={c} />)}
          {card && <HardenRepo card={card} />}
        </div>
      ) : health.failed ? (
        <PanelError text="Couldn't check the repo." testid="health_retry" onRetry={health.reload} />
      ) : (
        <EmptyHint text="Checking…" />
      )}
    </PanelSection>
  );
}

function CheckRow({ check }: { check: HealthCheck }): ReactElement {
  return (
    <div className="panel-check" data-testid={`health_${check.id}`} data-ok={check.ok}>
      <span className="panel-check__mark" role="img" aria-label={check.ok ? "Present" : "Missing"}>
        <Icon name={check.ok ? "check" : "close"} size={14} />
      </span>
      <span className="panel-check__body">
        <span>{check.label}</span>
        <span className="panel-check__detail">{check.detail}</span>
      </span>
    </div>
  );
}

function HardenRepo({ card }: { card: NewCard }): ReactElement {
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const create = () => {
    setState("busy");
    hubRequest("card.create", card).then(() => setState("done"), () => setState("failed"));
  };
  if (state === "done") return <Toast text={`Added to Backlog: «${card.title}»`} testid="harden_notice" />;
  return (
    <div className="panel-harden">
      <Button variant="secondary" testid="harden_repo" disabled={state === "busy"} onClick={create}>Harden repo</Button>
      {state === "failed" && <span className="panel-harden__error" role="alert" data-testid="harden_error">Couldn't create the card.</span>}
    </div>
  );
}
