// Tests de la tarjeta 1.2 (tarjeta-de-peticion.md, clarify.md, plan-review.md,
// blast-radius.md): render estático como en kit.test.tsx más la lógica pura
// (formulario, bloques, diff). El montaje en el chat es de la 1.1.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RequestCard } from "../kit/RequestCard.tsx";
import { PermissionCard } from "./PermissionCard.tsx";
import { PermissionCards } from "./PermissionCards.tsx";
import { QuestionCard } from "./QuestionCard.tsx";
import { answerOf, canSkip, chosen, emptyForm, formAnswers, isSkipped, needsAnswer, skip, toggleChoice, withNote } from "./questionForm.ts";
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

describe("PermissionCards", () => {
  test("a thread's permission says which thread it waits in; the chat's own does not", () => {
    const child = { ...plainPermission, requestId: "perm-child", sessionId: "s-child", personaId: "jamie" };
    const html = renderToStaticMarkup(
      <PermissionCards
        permissions={[plainPermission, child]}
        personas={[{ id: "kai", name: "Kai" }, { id: "jamie", name: "Jamie" }]}
        threadTitle={(id) => (id === "s-child" ? "Fix the login" : undefined)}
        onRespond={() => {}}
      />,
    );
    expect(html).toContain('data-testid="permission_card_perm-2"');
    expect(html).toContain('data-testid="permission_card_perm-child"');
    expect(html).toContain("Kai wants to use Read");
    expect(html).toContain("Jamie wants to use Read");
    expect(html).toContain("In Fix the login");
    expect(html.match(/In Fix the login/g)).toHaveLength(1);
  });
});

describe("PermissionCard", () => {
  test("plain permission: Allow/Always/Deny without impact", () => {
    const html = renderToStaticMarkup(<PermissionCard request={plainPermission} onRespond={() => {}} />);
    expect(html).toContain("Kai wants to use Read");
    expect(html).toContain("Allow");
    expect(html).toContain("Always");
    expect(html).not.toContain("perm_impact");
  });

  test("destructive: impact and Deny prominent with double-tap for Allow", () => {
    const html = renderToStaticMarkup(<PermissionCard request={destructivePermission} onRespond={() => {}} />);
    expect(html).toContain('data-testid="perm_impact"');
    expect(html).toContain("rm deletes 2 files (8 KB): build");
    expect(html).toContain(">Deny<");
    expect(html).toContain(">Allow<");
    expect(html).not.toContain("Always");
  });
});

describe("QuestionCard", () => {
  test("pending: one question at a time with 1 of N, Next and Skip (card a1321e77)", () => {
    const html = renderToStaticMarkup(<QuestionCard set={clarifySet} onSubmit={() => {}} />);
    expect(html).toContain(`data-testid="questions_card_${clarifySet.id}"`);
    expect(html).toContain("Waiting for your answer");
    expect(html).toContain(`data-testid="questions_step_${clarifySet.id}"`);
    expect(html).toContain(`>1 of ${clarifySet.questions.filter((q) => q.decided == null).length}<`);
    expect(html).toContain('data-testid="q_qs-clarify-1_Q1_a"');
    expect(html).toContain('data-testid="q_qs-clarify-1_Q1_other"');
    expect(html).not.toContain('data-testid="q_qs-clarify-1_Q2_a"');
    expect(html).toContain("Recommended");
    expect(html).toContain("★");
    expect(html).toContain("A. SCOPE");
    expect(html).toContain(`data-testid="questions_next_${clarifySet.id}"`);
    expect(html).not.toContain(`questions_prev_${clarifySet.id}`);
    // Q1 es clave (★): no se puede saltar; Send answers solo en el resumen.
    expect(html).not.toContain(`questions_skip_${clarifySet.id}`);
    expect(html).not.toContain(`questions_submit_${clarifySet.id}`);
  });

  test("a single question: no stepper, Skip and Send answers right away", () => {
    const one = { ...clarifySet, questions: [{ ...clarifySet.questions[1]!, decided: undefined }] };
    const html = renderToStaticMarkup(<QuestionCard set={one} onSubmit={() => {}} />);
    expect(html).not.toContain("questions_step_");
    expect(html).toContain(`questions_skip_${one.id}`);
    expect(html).toContain(`questions_submit_${one.id}`);
  });

  test("skip: key questions can't, skipped ones are not sent and choosing again un-skips", () => {
    const [q1, q2] = clarifySet.questions;
    expect(canSkip(q1!)).toBe(false);
    expect(skip(emptyForm(), q1!)).toEqual(emptyForm());
    const skipped = skip(emptyForm(), q2!);
    expect(isSkipped(skipped, q2!)).toBe(true);
    expect(formAnswers(clarifySet, skipped).Q2).toBeUndefined();
    expect(formAnswers(clarifySet, emptyForm()).Q2).toEqual({ options: ["a"], note: "" });
    const back = toggleChoice(skipped, q2!, "c");
    expect(isSkipped(back, q2!)).toBe(false);
    expect(formAnswers(clarifySet, back).Q2).toEqual({ options: ["a", "c"], note: "" });
    expect(answerOf(withNote(skipped, q2!, "x"), q2!)).toEqual({ options: ["a"], note: "x" });
  });

  test("a key (★) question without an answer blocks Next and Send: it can't be skipped with Next either (review gum)", () => {
    const keyOpen = { ...clarifySet.questions[2]!, key: true };
    expect(needsAnswer(emptyForm(), keyOpen)).toBe(true);
    expect(needsAnswer(withNote(emptyForm(), keyOpen, "In ~/.potion"), keyOpen)).toBe(false);
    // Con recomendada ya marcada no bloquea; sin opción elegida, sí.
    expect(needsAnswer(emptyForm(), clarifySet.questions[0]!)).toBe(false);
    const cleared = { ...emptyForm(), choices: { Q1: [] } };
    expect(needsAnswer(cleared, clarifySet.questions[0]!)).toBe(true);
    const set = { ...clarifySet, questions: [keyOpen, clarifySet.questions[1]!] };
    const html = renderToStaticMarkup(<QuestionCard set={set} onSubmit={() => {}} />);
    expect(html).toMatch(/data-testid="questions_next_qs-clarify-1"[^>]*disabled=""/);
    expect(html).toContain(`data-testid="questions_required_${set.id}"`);
    const single = { ...clarifySet, questions: [keyOpen] };
    expect(renderToStaticMarkup(<QuestionCard set={single} onSubmit={() => {}} />)).toMatch(/data-testid="questions_submit_qs-clarify-1"[^>]*disabled=""/);
    expect(renderToStaticMarkup(<QuestionCard set={clarifySet} onSubmit={() => {}} />)).not.toContain("questions_required_");
  });

  test("question count: singular for one, plural for several (card ac320874)", () => {
    const one = { ...clarifySet, questions: [{ ...clarifySet.questions[0]!, decided: undefined }] };
    const html1 = renderToStaticMarkup(<QuestionCard set={one} onSubmit={() => {}} />);
    expect(html1).toContain(">1 question<");
    expect(html1).not.toContain("1 questions");
    const two = { ...clarifySet, questions: clarifySet.questions.slice(0, 2).map((q) => ({ ...q, decided: undefined })) };
    expect(renderToStaticMarkup(<QuestionCard set={two} onSubmit={() => {}} />)).toContain(">2 questions<");
  });

  test("form: recommended checked, toggle and Other without note is dropped", () => {
    expect(chosen(emptyForm(), clarifySet.questions[0]!)).toEqual(["a"]);
    const f1 = toggleChoice(emptyForm(), clarifySet.questions[1]!, "b");
    expect(chosen(f1, clarifySet.questions[1]!).sort()).toEqual(["a", "b"]);
    const radio = toggleChoice(emptyForm(), clarifySet.questions[0]!, "b");
    expect(chosen(radio, clarifySet.questions[0]!)).toEqual(["b"]);
    const other = withNote(toggleChoice(emptyForm(), clarifySet.questions[0]!, "other"), clarifySet.questions[0]!, "");
    expect(formAnswers(clarifySet, other).Q1).toBeUndefined();
    const noted = withNote(emptyForm(), clarifySet.questions[2]!, "hi");
    expect(formAnswers(clarifySet, noted).Q3).toEqual({ options: [], note: "hi" });
  });

  test("answered: answers without controls; expired: no controls", () => {
    const answered = renderToStaticMarkup(<QuestionCard set={answeredSet} onSubmit={() => {}} />);
    expect(answered).toContain("Answered");
    expect(answered).toContain("→ Everything waiting on you");
    expect(answered).toContain("Desktop first");
    expect(answered).not.toContain("questions_submit_");
    const expired = renderToStaticMarkup(<QuestionCard set={expiredSet} onSubmit={() => {}} />);
    expect(expired).toContain("Expired");
    expect(expired).not.toContain("<input");
  });
});

describe("PlanCard", () => {
  test("texts per state and vN · N comments meta", () => {
    expect(planCardTitle(pendingPlan)).toBe("Plan ready for review");
    expect(planStatusText(pendingPlan)).toBe("Waiting for your review");
    expect(planMeta(pendingPlan)).toBe("v2 · 2 comments");
    expect(planCardTitle(approvedPlan)).toBe("Plan approved");
  });

  test("card in chat with Review plan", () => {
    const html = renderToStaticMarkup(<PlanCard plan={pendingPlan} onOpen={() => {}} />);
    expect(html).toContain('data-testid="plan_card"');
    expect(html).toContain("Plan ready for review");
    expect(html).toContain("Add a README");
    expect(html).toContain("v2 · 2 comments");
    expect(html).toContain("Review plan");
  });
});

describe("planText", () => {
  test("blocks: heading, paragraph and each step with subpoints", () => {
    expect(splitPlanBlocks(planV1)).toEqual([
      "# Add a README",
      "This project needs documentation.",
      "1. Write the intro.",
      "2. Add install steps.",
      "3. Add a license section.",
    ]);
    expect(startsWithHeading(planV1)).toBe(true);
  });

  test("fenced code goes whole", () => {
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
  test("document: back, versions, blocks, comments and decision", () => {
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

  test("approved: no Edit and decision disabled", () => {
    const html = renderToStaticMarkup(<PlanDoc plan={approvedPlan} texts={{ 2: planV2 }} actions={noopPlanActions} onBack={() => {}} />);
    expect(html).toContain("Approved");
    expect(html).not.toContain('data-testid="plan_edit"');
    expect(html).toContain("The agent is not waiting for an answer on this plan.");
  });

  test("hub error in red on the decision", () => {
    const html = renderToStaticMarkup(
      <PlanDoc plan={pendingPlan} texts={planTexts} actions={noopPlanActions} onBack={() => {}} error="not_pending" />,
    );
    expect(html).toContain('data-testid="plan_error"');
  });
});
