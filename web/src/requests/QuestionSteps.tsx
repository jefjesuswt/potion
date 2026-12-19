// Formulario por pasos de un set pendiente (clarify.md, estados 14–18): una
// pregunta a la vez con Back/Skip/Next e indicador «2 of 5»; al final, un
// resumen para revisar (con Edit por pregunta) y «Send answers». Lo elegido
// vive en un solo QuestionForm, así que volver atrás lo conserva.
import { useState, type ReactElement } from "react";
import { Button } from "../kit/Button.tsx";
import { Chip } from "../kit/Chip.tsx";
import { OTHER_OPTION_ID, type Question, type QuestionAnswer, type QuestionSet } from "./types.ts";
import { AnswerView, GroupedQuestions, QuestionShell } from "./QuestionParts.tsx";
import {
  answerOf,
  canSkip,
  chosen,
  emptyForm,
  formAnswers,
  isSkipped,
  needsAnswer,
  openQuestions,
  skip,
  toggleChoice,
  withNote,
  type QuestionForm,
} from "./questionForm.ts";

/** Con más pasos, los puntos no caben en un móvil: solo el texto. */
const MAX_DOTS = 10;

function Progress({ setId, steps, at, form }: { setId: string; steps: Question[]; at: number; form: QuestionForm }): ReactElement {
  const review = at >= steps.length;
  return (
    <div className="kit-requestcard--progress" data-testid={`questions_step_${setId}`}>
      {steps.length <= MAX_DOTS && (
        <span className="kit-requestcard--dots" aria-hidden="true">
          {steps.map((q, i) => {
            const state = i === at ? "current" : isSkipped(form, q) ? "skipped" : i < at || review ? "done" : "todo";
            return <span key={q.id} className={`kit-requestcard--dot kit-requestcard--dot-${state}`} />;
          })}
        </span>
      )}
      <span className="kit-requestcard--progress-text">{review ? "Review your answers" : `${at + 1} of ${steps.length}`}</span>
    </div>
  );
}

function QuestionStep({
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
  const picked = isSkipped(form, q) ? [] : chosen(form, q);
  const options = q.options.length === 0 ? [] : [...q.options, { id: OTHER_OPTION_ID, text: "Other: I'll write it below" }];
  const inputType = q.multiple === true ? "checkbox" : "radio";
  return (
    <QuestionShell q={q} extra={isSkipped(form, q) ? <Chip text="Skipped" tone="neutral" size="small" className="kit-requestcard--skipped" /> : undefined}>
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

function Summary({ set, form, onEdit }: { set: QuestionSet; form: QuestionForm; onEdit: (q: Question) => void }): ReactElement {
  return (
    <div data-testid={`questions_summary_${set.id}`}>
      <GroupedQuestions
        setId={set.id}
        questions={set.questions}
        render={(q) => (
          <QuestionShell
            q={q}
            extra={
              q.decided == null ? (
                <>
                  {isSkipped(form, q) && <Chip text="Skipped" tone="neutral" size="small" className="kit-requestcard--skipped" testid={`q_skipped_${set.id}_${q.id}`} />}
                  <Button variant="ghost" testid={`q_edit_${set.id}_${q.id}`} className="kit-requestcard--edit" onClick={() => onEdit(q)}>
                    Edit
                  </Button>
                </>
              ) : undefined
            }
          >
            <AnswerView q={q} answer={answerOf(form, q)} empty={isSkipped(form, q) ? "You skipped this one" : "No answer"} />
          </QuestionShell>
        )}
      />
    </div>
  );
}

export function QuestionSteps({
  set,
  onSubmit,
}: {
  set: QuestionSet;
  onSubmit: (answers: Record<string, QuestionAnswer>) => void;
}): ReactElement {
  const [form, setForm] = useState<QuestionForm>(emptyForm);
  const steps = openQuestions(set);
  // Con una sola pregunta (lo normal en AskUserQuestion) no hace falta resumen.
  const single = steps.length === 1 && set.questions.length === 1;
  const [at, setAt] = useState(0);
  const q = steps[at];
  const send = () => onSubmit(formAnswers(set, form));
  // Una clave (★) sin respuesta bloquea Next/Review y Send answers.
  const blocked = q != null ? needsAnswer(form, q) : steps.some((x) => needsAnswer(form, x));
  // Desde el resumen (Edit), Next vuelve al resumen en vez de recorrer el resto.
  const [editing, setEditing] = useState(false);
  const next = () => {
    if (editing) setEditing(false);
    setAt((i) => (editing ? steps.length : Math.min(i + 1, steps.length)));
  };
  return (
    <>
      {!single && <Progress setId={set.id} steps={steps} at={at} form={form} />}
      {q == null ? (
        <Summary
          set={set}
          form={form}
          onEdit={(x) => {
            setEditing(true);
            setAt(steps.indexOf(x));
          }}
        />
      ) : (
        <div data-testid={`questions_current_${set.id}_${q.id}`}>
          {q.group != null && (
            <p data-testid={`q_group_${set.id}`} className="kit-requestcard--group">
              {q.group.toUpperCase()}
            </p>
          )}
          <QuestionStep setId={set.id} q={q} form={form} onForm={setForm} />
        </div>
      )}
      {blocked && (
        <p className="kit-requestcard--required" data-testid={`questions_required_${set.id}`}>
          ★ questions need an answer before you go on
        </p>
      )}
      <div className="kit-requestcard--actions kit-requestcard--steps">
        {at > 0 && (
          <Button
            variant="ghost"
            testid={`questions_prev_${set.id}`}
            className="kit-requestcard--back"
            onClick={() => {
              setEditing(false);
              setAt(at - 1);
            }}
          >
            Back
          </Button>
        )}
        {q != null && canSkip(q) && (
          <Button
            variant="ghost"
            testid={`questions_skip_${set.id}`}
            onClick={() => {
              const skipped = skip(form, q);
              setForm(skipped);
              if (single) onSubmit(formAnswers(set, skipped));
              else next();
            }}
          >
            Skip
          </Button>
        )}
        {q == null || single ? (
          <Button variant="primary" testid={`questions_submit_${set.id}`} disabled={blocked} onClick={send}>
            Send answers
          </Button>
        ) : (
          <Button variant="primary" testid={`questions_next_${set.id}`} disabled={blocked} onClick={next}>
            {editing ? "Back to review" : at === steps.length - 1 ? "Review" : "Next"}
          </Button>
        )}
      </div>
    </>
  );
}
