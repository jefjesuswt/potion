// Tests de la tarjeta 1.2 (tarjeta-de-peticion.md, clarify.md, plan-review.md,
// blast-radius.md): render estático como en kit.test.tsx más la lógica pura
// (formulario, bloques, diff). El montaje en el chat es de la 1.1.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RequestCard } from "../kit/RequestCard.tsx";
import { PermissionCard } from "./PermissionCard.tsx";
import { QuestionCard, chosen, emptyForm, formAnswers, toggleChoice, withNote } from "./QuestionCard.tsx";
import { PlanCard, planCardTitle, planMeta, planStatusText } from "./PlanCard.tsx";
import { PlanDoc, type PlanActions } from "./PlanDoc.tsx";
import { lineCount, planDiff, splitPlanBlocks, startsWithHeading } from "./planText.ts";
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

const noopPlanActions: PlanActions = {
  loadVersion: async () => "",
  comment: () => {},
  deleteComment: () => {},
  edit: () => {},
  approve: () => {},
  requestChanges: () => {},
};

const planTexts: Record<number, string> = { 1: planV1, 2: planV2 };

describe("RequestCard", () => {
  test("esperando: borde de aviso y live region; resuelta: borde normal", () => {
    const waiting = renderToStaticMarkup(<RequestCard title="T" waiting />);
    expect(waiting).toContain("kit-requestcard--waiting");
    expect(waiting).toContain('aria-live="polite"');
    const done = renderToStaticMarkup(<RequestCard title="T" waiting={false} />);
    expect(done).not.toContain("kit-requestcard--waiting");
    expect(done).not.toContain("aria-live");
  });

  test("acciones a la derecha y test tag libre", () => {
    const html = renderToStaticMarkup(
      <RequestCard title="T" waiting testid="my_card" actions={<button>Go</button>}>
        <p>body</p>
      </RequestCard>,
    );
    expect(html).toContain('data-testid="my_card"');
    expect(html).toContain("kit-requestcard--actions");
  });
});

describe("PermissionCard", () => {
  test("permiso normal: Allow/Always/Deny sin impacto", () => {
    const html = renderToStaticMarkup(<PermissionCard request={plainPermission} onRespond={() => {}} />);
    expect(html).toContain("Kai wants to use Read");
    expect(html).toContain("Allow");
    expect(html).toContain("Always");
    expect(html).not.toContain("perm_impact");
  });

  test("destructivo: impacto y Deny destacado con doble toque para Allow", () => {
    const html = renderToStaticMarkup(<PermissionCard request={destructivePermission} onRespond={() => {}} />);
    expect(html).toContain('data-testid="perm_impact"');
    expect(html).toContain("rm deletes 2 files (8 KB): build");
    expect(html).toContain(">Deny<");
    expect(html).toContain(">Allow<");
    expect(html).not.toContain("Always");
  });
});

describe("QuestionCard", () => {
  test("pendiente: tarjeta, radios/casillas, Otra, Recomendada, ★ y enviar", () => {
    const html = renderToStaticMarkup(<QuestionCard set={clarifySet} onSubmit={() => {}} />);
    expect(html).toContain(`data-testid="questions_card_${clarifySet.id}"`);
    expect(html).toContain("Waiting for your answer");
    expect(html).toContain('data-testid="q_qs-clarify-1_Q1_a"');
    expect(html).toContain('data-testid="q_qs-clarify-1_Q2_a"');
    expect(html).toContain('data-testid="q_qs-clarify-1_Q1_other"');
    expect(html).toContain("Recommended");
    expect(html).toContain("★");
    expect(html).toContain('data-testid="q_note_qs-clarify-1_Q3"');
    expect(html).toContain("Your answer");
    expect(html).toContain("Decided");
    expect(html).toContain(`data-testid="questions_submit_${clarifySet.id}"`);
    expect(html).toContain("A. ALCANCE");
  });

  test("formulario: recomendada marcada, toggle y Otra sin nota se quita", () => {
    expect(chosen(emptyForm(), clarifySet.questions[0]!)).toEqual(["a"]);
    const f1 = toggleChoice(emptyForm(), clarifySet.questions[1]!, "b");
    expect(chosen(f1, clarifySet.questions[1]!).sort()).toEqual(["a", "b"]);
    const radio = toggleChoice(emptyForm(), clarifySet.questions[0]!, "b");
    expect(chosen(radio, clarifySet.questions[0]!)).toEqual(["b"]);
    const other = withNote(toggleChoice(emptyForm(), clarifySet.questions[0]!, "other"), clarifySet.questions[0]!, "");
    expect(formAnswers(clarifySet, other).Q1).toBeUndefined();
    const noted = withNote(emptyForm(), clarifySet.questions[2]!, "hola");
    expect(formAnswers(clarifySet, noted).Q3).toEqual({ options: [], note: "hola" });
  });

  test("respondida: respuestas sin controles; caducada: sin controles", () => {
    const answered = renderToStaticMarkup(<QuestionCard set={answeredSet} onSubmit={() => {}} />);
    expect(answered).toContain("Answered");
    expect(answered).toContain("→ Todo lo que espera al usuario");
    expect(answered).toContain("Escritorio primero");
    expect(answered).not.toContain("questions_submit_");
    const expired = renderToStaticMarkup(<QuestionCard set={expiredSet} onSubmit={() => {}} />);
    expect(expired).toContain("Expired");
    expect(expired).not.toContain("<input");
  });
});

describe("PlanCard", () => {
  test("textos por estado y meta vN · N comments", () => {
    expect(planCardTitle(pendingPlan)).toBe("Plan ready for review");
    expect(planStatusText(pendingPlan)).toBe("Waiting for your review");
    expect(planMeta(pendingPlan)).toBe("v2 · 2 comments");
    expect(planCardTitle(approvedPlan)).toBe("Plan approved");
  });

  test("tarjeta en el chat con Review plan", () => {
    const html = renderToStaticMarkup(<PlanCard plan={pendingPlan} onOpen={() => {}} />);
    expect(html).toContain('data-testid="plan_card"');
    expect(html).toContain("Plan ready for review");
    expect(html).toContain("Add a README");
    expect(html).toContain("v2 · 2 comments");
    expect(html).toContain("Review plan");
  });
});

describe("planText", () => {
  test("bloques: encabezado, párrafo y cada paso con subpuntos", () => {
    expect(splitPlanBlocks(planV1)).toEqual([
      "# Add a README",
      "This project needs documentation.",
      "1. Write the intro.",
      "2. Add install steps.",
      "3. Add a license section.",
    ]);
    expect(startsWithHeading(planV1)).toBe(true);
  });

  test("código cercado va entero", () => {
    const blocks = splitPlanBlocks("Intro\n\n```sh\nrm -rf x\n```\n\nOutro");
    expect(blocks).toEqual(["Intro", "```sh\nrm -rf x\n```", "Outro"]);
  });

  test("diff LCS y singular de #53", () => {
    const lines = planDiff("a\nb", "a\nc");
    expect(lines.map((l) => l.kind)).toEqual(["same", "removed", "added"]);
    expect(lineCount(1)).toBe("1 line");
    expect(lineCount(3)).toBe("3 lines");
  });
});

describe("PlanDoc", () => {
  test("documento: volver, versiones, bloques, comentarios y decisión", () => {
    const html = renderToStaticMarkup(<PlanDoc plan={pendingPlan} texts={planTexts} actions={noopPlanActions} onBack={() => {}} />);
    expect(html).toContain('data-testid="plan_doc"');
    expect(html).toContain('data-testid="plan_back"');
    expect(html).toContain("Waiting for your review");
    expect(html).toContain('data-testid="plan_version_1"');
    expect(html).toContain('data-testid="plan_version_2"');
    expect(html).toContain('data-testid="plan_compare"');
    expect(html).toContain('data-testid="plan_edit"');
    expect(html).toContain('data-testid="plan_block_1"');
    expect(html).toContain('data-testid="plan_comment_btn_0"');
    expect(html).toContain("Not sent yet");
    expect(html).toContain('data-testid="plan_comment_delete_c-2"');
    expect(html).toContain("From v1");
    expect(html).toContain("Request changes (1)");
    expect(html).toContain('data-testid="plan_approve"');
  });

  test("aprobado: sin Edit y decisión desactivada", () => {
    const html = renderToStaticMarkup(<PlanDoc plan={approvedPlan} texts={{ 2: planV2 }} actions={noopPlanActions} onBack={() => {}} />);
    expect(html).toContain("Approved");
    expect(html).not.toContain('data-testid="plan_edit"');
    expect(html).toContain("The agent is not waiting for an answer on this plan.");
  });

  test("error del hub en rojo en la decisión", () => {
    const html = renderToStaticMarkup(
      <PlanDoc plan={pendingPlan} texts={planTexts} actions={noopPlanActions} onBack={() => {}} error="not_pending" />,
    );
    expect(html).toContain('data-testid="plan_error"');
  });
});
