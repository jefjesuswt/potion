import { OTHER_OPTION_ID, type QuestionAnswers, type QuestionDraft } from "../../protocol/index.ts";

export const ASK_USER_QUESTION = "AskUserQuestion";

type AskOption = { label: string; description?: string };
type AskQuestion = { question: string; header?: string; options?: AskOption[]; multiSelect?: boolean };
type AskInput = { questions?: AskQuestion[] };

const LETTERS = "abcdefgh";
/** Claude marca la propuesta con «(Recommended)» al final de la etiqueta. */
const RECOMMENDED = /\s*\((recommended|recomendad[ao])\)\s*$/i;

const questionsOf = (input: Record<string, unknown>): AskQuestion[] => ((input as AskInput).questions ?? []).filter((q) => q && typeof q.question === "string");

/** Las preguntas de AskUserQuestion como set del protocolo. Ids por posición: q1… y a, b… */
export function askDraft(input: Record<string, unknown>, toolUseId?: string): QuestionDraft | null {
  const questions = questionsOf(input);
  if (!questions.length) return null;
  return {
    source: "ask",
    toolUseId,
    questions: questions.map((q, i) => ({
      id: `q${i + 1}`,
      title: q.question,
      header: q.header || undefined,
      multiple: q.multiSelect || undefined,
      options: (q.options ?? []).map((o, j) => ({
        id: LETTERS[j] ?? String(j),
        text: o.label.replace(RECOMMENDED, "") || o.label,
        detail: o.description || undefined,
        recommended: RECOMMENDED.test(o.label) || undefined,
      })),
    })),
  };
}

/**
 * Las respuestas como las espera el SDK (code.claude.com/docs/en/agent-sdk/user-input): `answers` con la
 * pregunta como clave y las etiquetas separadas por «, » (o el texto de «Otra»), y la nota en `annotations`.
 */
export function askUpdatedInput(input: Record<string, unknown>, answers: QuestionAnswers): Record<string, unknown> {
  const out: Record<string, string> = {};
  const annotations: Record<string, { notes?: string; unanswered?: "skipped" }> = {};
  questionsOf(input).forEach((q, i) => {
    const a = answers[`q${i + 1}`];
    const labels = (a?.options ?? []).flatMap((id) => {
      if (id === OTHER_OPTION_ID) return a?.note ? [a.note] : [];
      const option = q.options?.[LETTERS.indexOf(id)];
      return option ? [option.label] : [];
    });
    const usedNoteAsOther = a?.options.includes(OTHER_OPTION_ID) ?? false;
    if (labels.length) out[q.question] = labels.join(", ");
    else if (a?.note) out[q.question] = a.note;
    else {
      out[q.question] = "(sin respuesta)";
      annotations[q.question] = { unanswered: "skipped" };
    }
    if (a?.note && labels.length && !usedNoteAsOther) annotations[q.question] = { notes: a.note };
  });
  return { ...input, answers: out, ...(Object.keys(annotations).length ? { annotations } : {}) };
}
