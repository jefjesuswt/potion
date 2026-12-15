// Preguntas del agente (clarify.md) sobre RequestCard: formulario mientras está
// pendiente (se envía de una vez con un solo `questions.answer`) y solo
// lectura una vez respondido o caducado. Sin tocar, cada pregunta trae
// marcada su opción recomendada; «Otra» sin nota se quita al enviar.
import { useState, type ReactElement, type ReactNode } from "react";
import { RequestCard } from "../kit/RequestCard.tsx";
import { Button } from "../kit/Button.tsx";
import { Chip } from "../kit/Chip.tsx";
import { OTHER_OPTION_ID, type Question, type QuestionAnswer, type QuestionSet } from "./types.ts";

export interface QuestionForm {
  choices: Record<string, string[]>;
  notes: Record<string, string>;
}

export function emptyForm(): QuestionForm {
  return { choices: {}, notes: {} };
}

function recommended(q: Question): string[] {
  return q.options.filter((o) => o.recommended).map((o) => o.id).slice(0, 1);
}

export function chosen(form: QuestionForm, q: Question): string[] {
  return form.choices[q.id] ?? recommended(q);
}

export function toggleChoice(form: QuestionForm, q: Question, optionId: string): QuestionForm {
  const current = chosen(form, q);
  const next =
    q.multiple === true
      ? current.includes(optionId)
        ? current.filter((id) => id !== optionId)
        : [...current, optionId]
      : [optionId];
  return { ...form, choices: { ...form.choices, [q.id]: next } };
}

export function withNote(form: QuestionForm, q: Question, text: string): QuestionForm {
  return { ...form, notes: { ...form.notes, [q.id]: text } };
}

/** Todo para un solo `questions.answer` («Otra» sin texto no dice nada). */
export function formAnswers(set: QuestionSet, form: QuestionForm): Record<string, QuestionAnswer> {
  const out: Record<string, QuestionAnswer> = {};
  for (const q of set.questions) {
    if (q.decided != null) continue;
    const note = (form.notes[q.id] ?? "").trim();
    let options = chosen(form, q);
    if (note === "") options = options.filter((id) => id !== OTHER_OPTION_ID);
    if (options.length === 0 && note === "") continue;
    out[q.id] = { options, note };
  }
  return out;
}

function statusPill(status: QuestionSet["status"]): ReactElement {
  if (status === "pending") return <Chip text="Waiting for your answer" tone="warn" testid="questions_status" />;
  if (status === "answered") return <Chip text="Answered" tone="ok" testid="questions_status" />;
  return <Chip text="Expired" tone="neutral" testid="questions_status" />;
}

function QuestionShell({ q, children }: { q: Question; children: ReactElement | ReactElement[] }): ReactElement {
  return (
    <div className="kit-requestcard--question">
      <div className="kit-requestcard--question-head">
        <span className="kit-requestcard--qid">{q.id}</span>
        <span className="kit-requestcard--qtitle">{q.key === true ? `★ ${q.title}` : q.title}</span>
        {q.header && <Chip text={q.header} tone="neutral" size="small" />}
        {q.decided != null && <Chip text="Decided" tone="ok" size="small" testid="question_decided" />}
      </div>
      {q.context && <p className="kit-requestcard--qcontext">{q.context}</p>}
      {children}
    </div>
  );
}

function PendingQuestion({
  setId,
  q,
  form,
  onForm,
}: {
  setId: string;
  q: Question;
  form: QuestionForm;
  onForm: (f: QuestionForm) => void;
}): ReactElement {
  const picked = chosen(form, q);
  const options = q.options.length === 0 ? [] : [...q.options, { id: OTHER_OPTION_ID, text: "Other: I'll write it below" }];
  const inputType = q.multiple === true ? "checkbox" : "radio";
  return (
    <QuestionShell q={q}>
      <>
        {options.map((o) => (
          <label key={o.id} data-testid={`q_${setId}_${q.id}_${o.id}`} className="kit-requestcard--option">
            <input
              type={inputType}
              name={q.multiple === true ? undefined : `q_${setId}_${q.id}`}
              checked={picked.includes(o.id)}
              onChange={() => onForm(toggleChoice(form, q, o.id))}
            />
            <span>
              <span className="kit-requestcard--option-text">{o.text}</span>
              {o.recommended === true && <Chip text="Recommended" tone="info" size="small" testid={`q_recommended_${setId}_${q.id}`} />}
              {o.detail && <span className="kit-requestcard--qcontext">{o.detail}</span>}
            </span>
          </label>
        ))}
        <textarea
          data-testid={`q_note_${setId}_${q.id}`}
          className="kit-requestcard--note"
          placeholder={q.options.length === 0 ? "Your answer" : "Note (optional) or your own answer"}
          value={form.notes[q.id] ?? ""}
          onChange={(e) => onForm(withNote(form, q, e.target.value))}
          rows={q.options.length === 0 ? 3 : 2}
        />
      </>
    </QuestionShell>
  );
}

function ReadOnlyQuestion({ q, answer }: { q: Question; answer?: QuestionAnswer }): ReactElement {
  return (
    <QuestionShell q={q}>
      {q.decided != null ? (
        <p className="kit-requestcard--body">{q.decided}</p>
      ) : answer == null ? (
        <p className="kit-requestcard--body kit-requestcard--muted">No answer</p>
      ) : (
        <>
          {answer.options.filter((id) => id !== OTHER_OPTION_ID).length > 0 && (
            <p className="kit-requestcard--body">
              →{" "}
              {answer.options
                .filter((id) => id !== OTHER_OPTION_ID)
                .map((id) => q.options.find((o) => o.id === id)?.text ?? id)
                .join(" + ")}
            </p>
          )}
          {answer.note !== "" && <p className="kit-requestcard--body kit-requestcard--muted">{answer.note}</p>}
        </>
      )}
    </QuestionShell>
  );
}

export function QuestionCard({
  set,
  personaName,
  leading,
  onSubmit,
}: {
  set: QuestionSet;
  personaName?: string;
  /** Mascota de quien pregunta (en el chat). */
  leading?: ReactNode;
  onSubmit: (answers: Record<string, QuestionAnswer>) => void;
}): ReactElement {
  const pending = set.status === "pending";
  const [form, setForm] = useState<QuestionForm>(emptyForm);
  const open = set.questions.filter((q) => q.decided == null).length;
  let group: string | undefined;
  return (
    <RequestCard
      title={set.title ?? `${personaName ?? set.personaName ?? "The agent"} has questions for you`}
      waiting={pending}
      leading={leading}
      testid={`questions_card_${set.id}`}
      status={statusPill(set.status)}
    >
      {set.subtitle && <p className="kit-requestcard--body kit-requestcard--muted">{set.subtitle}</p>}
      <p className="kit-requestcard--body kit-requestcard--muted">{open} {open === 1 ? "question" : "questions"}</p>
      {set.questions.map((q) => {
        const head =
          q.group != null && q.group !== group ? (
            <p key={`g-${q.id}`} data-testid={`q_group_${set.id}`} className="kit-requestcard--group">
              {q.group.toUpperCase()}
            </p>
          ) : null;
        group = q.group;
        return (
          <span key={q.id}>
            {head}
            {pending && q.decided == null ? (
              <PendingQuestion setId={set.id} q={q} form={form} onForm={setForm} />
            ) : (
              <ReadOnlyQuestion q={q} answer={set.answers?.[q.id]} />
            )}
          </span>
        );
      })}
      {pending && (
        <div className="kit-requestcard--actions">
          <Button
            variant="primary"
            testid={`questions_submit_${set.id}`}
            onClick={() => onSubmit(formAnswers(set, form))}
          >
            Send answers
          </Button>
        </div>
      )}
    </RequestCard>
  );
}
