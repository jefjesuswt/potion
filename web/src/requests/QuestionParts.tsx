// Piezas de solo lectura de las preguntas (clarify.md): la caja de una
// pregunta, su respuesta y la lista con etiquetas de grupo. Las usan la
// tarjeta respondida y el resumen del formulario por pasos.
import { type ReactElement, type ReactNode } from "react";
import { Chip } from "../kit/Chip.tsx";
import { OTHER_OPTION_ID, type Question, type QuestionAnswer } from "./types.ts";

export function QuestionShell({
  q,
  extra,
  children,
}: {
  q: Question;
  /** Algo más en la cabecera (p. ej. «Skipped» o «Edit» en el resumen). */
  extra?: ReactNode;
  children: ReactElement | ReactElement[];
}): ReactElement {
  return (
    <div className="kit-requestcard--question">
      <div className="kit-requestcard--question-head">
        <span className="kit-requestcard--qid">{q.id}</span>
        <span className="kit-requestcard--qtitle">{q.key === true ? `★ ${q.title}` : q.title}</span>
        {q.header && <Chip text={q.header} tone="neutral" size="small" />}
        {q.decided != null && <Chip text="Decided" tone="ok" size="small" testid="question_decided" />}
        {extra}
      </div>
      {q.context && <p className="kit-requestcard--qcontext">{q.context}</p>}
      {children}
    </div>
  );
}

/** Lo respondido (o la decisión) sin controles: tarjeta respondida y resumen antes de enviar. */
export function AnswerView({ q, answer, empty = "No answer" }: { q: Question; answer?: QuestionAnswer; empty?: string }): ReactElement {
  if (q.decided != null) return <p className="kit-requestcard--body">{q.decided}</p>;
  if (answer == null) return <p className="kit-requestcard--body kit-requestcard--muted">{empty}</p>;
  const picked = answer.options.filter((id) => id !== OTHER_OPTION_ID);
  return (
    <>
      {picked.length > 0 && (
        <p className="kit-requestcard--body">→ {picked.map((id) => q.options.find((o) => o.id === id)?.text ?? id).join(" + ")}</p>
      )}
      {answer.note !== "" && <p className="kit-requestcard--body kit-requestcard--muted">{answer.note}</p>}
    </>
  );
}

/** Lista con la etiqueta de grupo delante de su primera pregunta. */
export function GroupedQuestions({
  setId,
  questions,
  render,
}: {
  setId: string;
  questions: Question[];
  render: (q: Question) => ReactElement;
}): ReactElement {
  let group: string | undefined;
  return (
    <>
      {questions.map((q) => {
        const head =
          q.group != null && q.group !== group ? (
            <p data-testid={`q_group_${setId}`} className="kit-requestcard--group">
              {q.group.toUpperCase()}
            </p>
          ) : null;
        group = q.group;
        return (
          <span key={q.id}>
            {head}
            {render(q)}
          </span>
        );
      })}
    </>
  );
}
