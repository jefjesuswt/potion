// Learnings to review (ajustes.md 4-5, memoria-reflect.md 2-6): pantalla
// propia fuera de Ajustes. Propuestas pendientes plegadas por persona, con
// aprobar/rechazar, aviso de compactación y páginas de 20; «Look for
// learnings» lanza memory.reflect sobre la última sesión con actividad.
import { useCallback, useEffect, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { Button } from "../kit/Button.tsx";
import { Chip } from "../kit/Chip.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { personaLook } from "../kit/mascot/look.ts";
import { PageSection } from "../kit/Page.tsx";
import { hubRequest } from "../client/hub-request.ts";
import { usePersonaList } from "../persona/types.ts";
import { PAGE, compactionNotice, groupPending, isMemoryFull, type MemoryProposal } from "./learnings.ts";
import "./settings.css";

interface FullError {
  personaId: string;
  name: string;
}

async function latestSessionId(): Promise<string> {
  const list = await hubRequest<Array<{ id: string; updatedAt: number }>>("sessions.list", {});
  const last = [...list].sort((a, b) => b.updatedAt - a.updatedAt)[0];
  if (!last) throw new Error("Open a session with some activity to look for learnings.");
  return last.id;
}

export function LearningsScreen(): ReactElement {
  const navigate = useNavigate();
  const { personas } = usePersonaList();
  const [list, setList] = useState<MemoryProposal[] | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [error, setError] = useState<string | null>(null);
  const [full, setFull] = useState<FullError | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reflecting, setReflecting] = useState(false);
  const load = useCallback(() => {
    hubRequest<MemoryProposal[]>("memory.proposals.list", { status: "pending" })
      .then(setList)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load learnings."));
  }, []);
  useEffect(load, [load]);
  const name = (id: string): string => personas?.find((p) => p.id === id)?.name ?? id;

  const resolve = (p: MemoryProposal, decision: "approve" | "reject"): void => {
    setBusy(p.id);
    hubRequest("memory.proposal.resolve", { proposalId: p.id, decision })
      .then(() => {
        setError(null);
        setFull(null);
        setList((l) => (l ?? []).filter((x) => x.id !== p.id));
      })
      .catch((e) => {
        if (decision === "approve" && isMemoryFull(e)) setFull({ personaId: p.personaId, name: name(p.personaId) });
        else setError(e instanceof Error ? e.message : "Failed to update proposal.");
      })
      .finally(() => setBusy(null));
  };
  const reflect = (): void => {
    setReflecting(true);
    latestSessionId()
      .then((sessionId) => hubRequest("memory.reflect", { sessionId }))
      .then(() => {
        setError(null);
        load();
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to look for learnings."))
      .finally(() => setReflecting(false));
  };

  const pending = (list ?? []).filter((p) => p.status === "pending");
  const groups = groupPending(pending, shown);
  return (
    <main data-testid="learnings_screen" className="settings-page">
      <ScreenHeader title="Learnings" back="/settings" />
      <PageSection
        title="Learnings to review"
        action={
          <Button variant="secondary" testid="memory_reflect_run" disabled={reflecting} onClick={reflect}>
            {reflecting ? "Looking…" : "Look for learnings"}
          </Button>
        }
      >
        {(error || full) && (
          <div className="settings-error settings-pad" data-testid="memory_proposals_error">
            {full ? (
              <>
                MEMORY.md of {full.name} is full: trim it in Settings → Knowledge first.{" "}
                <Button variant="ghost" testid="memory_full_open" onClick={() => navigate(`/settings/knowledge?persona=${full.personaId}`)}>
                  Open {full.name}
                </Button>
              </>
            ) : (
              error
            )}
          </div>
        )}
        {list === null && !error && <EmptyHint text="Loading…" className="settings-pad" />}
        {list !== null && pending.length === 0 && (
          <EmptyHint text="No learnings to review" testid="memory_proposals_empty" className="settings-pad" />
        )}
        {groups.map((g) => {
          const persona = personas?.find((p) => p.id === g.personaId);
          const look = personaLook(persona ?? { id: g.personaId });
          return (
            <section key={g.personaId} className="learnings-group" data-testid={`memory_proposal_group_${g.personaId}`}>
              <h3 className="learnings-group__head">
                <Mascot shape={look.shape} color={look.color} hat={look.hat} primary={look.primary} size={24} />
                {name(g.personaId)}
                <span className="learnings-group__count">{g.items.length}</span>
              </h3>
              {g.items.map((p) => {
                const notice = compactionNotice(p.replaces);
                return (
                  <article key={p.id} className="settings-inset learnings-item" data-testid={`memory_proposal_${p.id}`}>
                    <p className="learnings-item__line">{p.line}</p>
                    <p className="learnings-item__reason">{p.reason}</p>
                    {notice && (
                      <div data-testid={`memory_proposal_replaces_${p.id}`} className="learnings-item__replaces">
                        <Chip tone="info" size="small" text={notice} />
                        {p.replaces?.map((r) => <span key={r}>{r}</span>)}
                      </div>
                    )}
                    <div className="learnings-item__actions">
                      <Button testid={`memory_approve_${p.id}`} disabled={busy === p.id} onClick={() => resolve(p, "approve")}>
                        Approve
                      </Button>
                      <Button variant="secondary" testid={`memory_reject_${p.id}`} disabled={busy === p.id} onClick={() => resolve(p, "reject")}>
                        Reject
                      </Button>
                    </div>
                  </article>
                );
              })}
            </section>
          );
        })}
        {pending.length > shown && (
          <div className="settings-pad">
            <Button variant="secondary" testid="memory_proposals_more" onClick={() => setShown((n) => n + PAGE)}>
              Show more
            </Button>
          </div>
        )}
      </PageSection>
    </main>
  );
}
