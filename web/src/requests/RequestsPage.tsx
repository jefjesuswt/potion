// Página /requests (solo dev, como /kit): todos los estados de la tarjeta 1.2
// para verificar a mano y sacar las capturas (escritorio y 390 px).
// El montaje real en el chat es de la tarjeta 1.1; aquí las tarjetas viven
// sueltas con los fixtures del protocolo.
import { useState, type ReactElement } from "react";
import { useSearchParams } from "react-router-dom";
import { applyTheme, Dark, Light } from "../theme/tokens.ts";
import { PermissionCard } from "./PermissionCard.tsx";
import { QuestionCard } from "./QuestionCard.tsx";
import { interleaveFeed, splitQuestionSets } from "./questionPlacement.ts";
import { PlanCard } from "./PlanCard.tsx";
import { PlanDoc, PlanSummary, type PlanActions } from "./PlanDoc.tsx";
import {
  answeredSet,
  approvedPlan,
  clarifySet,
  destructivePermission,
  expiredSet,
  pendingPlan,
  plainPermission,
  planV1,
  planV2,
} from "./fixtures.ts";
import type { PermissionDecision, QuestionAnswer } from "./types.ts";

function Section({ title, testid, children }: { title: string; testid: string; children: ReactElement | ReactElement[] }) {
  return (
    <section data-testid={testid} className="kit-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

const planActions: PlanActions = {
  loadVersion: async () => "",
  comment: () => {},
  deleteComment: () => {},
  edit: () => {},
  approve: () => {},
  requestChanges: () => {},
};

/** Estados 11/13 en pequeño: la respondida con tool_use va en su sitio, la
 * caducada sin tool_use por fecha y la pendiente al final. */
function PlacementDemo(): ReactElement {
  const answered = { ...answeredSet, toolUseId: "toolu_1", createdAt: 1500 };
  const expired = { ...expiredSet, toolUseId: undefined, createdAt: 1200 };
  const messages = [
    { key: "m:1", ts: 1000, toolUseId: "toolu_1" },
    { key: "m:2", ts: 2000 },
  ];
  const placed = splitQuestionSets("s-1", [answered, clarifySet, expired], new Set(["toolu_1"]));
  const entries = interleaveFeed(messages, placed.history);
  return (
    <ol data-testid="requests_placement" className="kit-requestcard--muted">
      {entries.map((e) =>
        e.kind === "message" ? (
          <li key={e.item.key}>
            msg {e.item.key}
            {e.item.toolUseId && placed.inline.get(e.item.toolUseId) && (
              <> + inline {placed.inline.get(e.item.toolUseId)!.id} (at its tool_use)</>
            )}
          </li>
        ) : (
          <li key={`q:${e.set.id}`}>
            {e.set.id} by date (resolved without tool_use)
          </li>
        ),
      )}
      {placed.trailing.map((s) => (
        <li key={s.id}>{s.id} at the end (pending)</li>
      ))}
    </ol>
  );
}

export function RequestsPage(): ReactElement {
  const [q] = useSearchParams();
  const forced = q.get("theme");
  const tokens = forced === "dark" ? Dark : forced === "light" ? Light : null;
  if (tokens) applyTheme(document.documentElement, tokens);
  const [last, setLast] = useState<string>("—");
  const answer = (label: string) => (a: Record<string, QuestionAnswer>) => setLast(`${label}: ${JSON.stringify(a)}`);
  const respond = (label: string) => (d: PermissionDecision, r: boolean) => setLast(`${label}: ${d} remember=${r}`);

  return (
    <main data-testid="requests_page" className="kit-page">
      <h1>Requests (1.2)</h1>
      <p data-testid="requests_last" className="kit-requestcard--muted">
        last action: {last}
      </p>
      <Section title="Permission — plain" testid="requests_section_perm_plain">
        <PermissionCard request={plainPermission} onRespond={respond("plain")} />
      </Section>
      <Section title="Permission — destructive + blast radius" testid="requests_section_perm_impact">
        <PermissionCard request={destructivePermission} onRespond={respond("destructive")} />
      </Section>
      <Section title="Clarify — pending" testid="requests_section_questions_pending">
        <QuestionCard set={clarifySet} onSubmit={answer("clarify")} />
      </Section>
      <Section title="Clarify — answered" testid="requests_section_questions_answered">
        <QuestionCard set={answeredSet} onSubmit={answer("answered")} />
      </Section>
      <Section title="Clarify — expired" testid="requests_section_questions_expired">
        <QuestionCard set={expiredSet} onSubmit={answer("expired")} />
      </Section>
      <Section title="Clarify — placement (states 11/13)" testid="requests_section_questions_placement">
        <PlacementDemo />
      </Section>
      <Section title="Plan — card pending + approved" testid="requests_section_plan_cards">
        <>
          <PlanCard plan={pendingPlan} onOpen={() => setLast("open plan-1")} />
          <PlanCard plan={approvedPlan} onOpen={() => setLast("open plan-2")} />
        </>
      </Section>
      <Section title="Plan — Agent summary row" testid="requests_section_plan_summary">
        <PlanSummary plan={pendingPlan} onOpen={() => setLast("open summary")} />
      </Section>
      <Section title="Plan — document pending (v2 + From v1)" testid="requests_section_plan_doc">
        <PlanDoc plan={pendingPlan} texts={{ 1: planV1, 2: planV2 }} actions={planActions} onBack={() => setLast("back")} />
      </Section>
      <Section title="Plan — document approved" testid="requests_section_plan_doc_approved">
        <PlanDoc plan={approvedPlan} texts={{ 2: planV2 }} actions={planActions} onBack={() => setLast("back")} />
      </Section>
      <Section title="Plan — hub error" testid="requests_section_plan_error">
        <PlanDoc plan={pendingPlan} texts={{ 1: planV1, 2: planV2 }} actions={planActions} onBack={() => {}} error="not_pending: the plan is no longer waiting" />
      </Section>
    </main>
  );
}
