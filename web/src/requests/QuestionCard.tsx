// Preguntas del agente (clarify.md) sobre RequestCard: mientras está pendiente,
// un formulario por pasos (QuestionSteps) que se envía de una vez con un solo
// `questions.answer`; solo lectura una vez respondido o caducado.
import { type ReactElement, type ReactNode } from "react";
import { RequestCard } from "../kit/RequestCard.tsx";
import { Chip } from "../kit/Chip.tsx";
import type { QuestionAnswer, QuestionSet } from "./types.ts";
import { AnswerView, GroupedQuestions, QuestionShell } from "./QuestionParts.tsx";
import { QuestionSteps } from "./QuestionSteps.tsx";
import { openQuestions } from "./questionForm.ts";



function statusPill(status: QuestionSet["status"]): ReactElement {
  if (status === "pending") return <Chip text="Waiting for your answer" tone="warn" testid="questions_status" />;
  if (status === "answered") return <Chip text="Answered" tone="ok" testid="questions_status" />;
  return <Chip text="Expired" tone="neutral" testid="questions_status" />;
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
  const open = openQuestions(set).length;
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
      {pending ? (
        <QuestionSteps set={set} onSubmit={onSubmit} />
      ) : (
        <GroupedQuestions
          setId={set.id}
          questions={set.questions}
          render={(q) => (
            <QuestionShell q={q}>
              <AnswerView q={q} answer={set.answers?.[q.id]} />
            </QuestionShell>
          )}
        />
      )}
    </RequestCard>
  );
}
