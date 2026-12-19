// Estado del formulario de preguntas (clarify.md): lo elegido, las notas y las
// saltadas. Sin tocar, cada pregunta trae marcada su recomendada; «Otra» sin
// nota y las saltadas no se envían (el agente las recibe sin respuesta).
import { OTHER_OPTION_ID, type Question, type QuestionAnswer, type QuestionSet } from "./types.ts";

export interface QuestionForm {
  choices: Record<string, string[]>;
  notes: Record<string, string>;
  skipped: Record<string, boolean>;
}

export function emptyForm(): QuestionForm {
  return { choices: {}, notes: {}, skipped: {} };
}

/** Las que se responden (las decididas solo se muestran). */
export function openQuestions(set: Pick<QuestionSet, "questions">): Question[] {
  return set.questions.filter((q) => q.decided == null);
}

/** Las clave (★) no se pueden saltar; el resto, sí. */
export function canSkip(q: Question): boolean {
  return q.key !== true && q.decided == null;
}

function recommended(q: Question): string[] {
  return q.options.filter((o) => o.recommended).map((o) => o.id).slice(0, 1);
}

export function chosen(form: QuestionForm, q: Question): string[] {
  return form.choices[q.id] ?? recommended(q);
}

function unskip(form: QuestionForm, q: Question): Record<string, boolean> {
  const { [q.id]: _, ...rest } = form.skipped;
  return rest;
}

export function toggleChoice(form: QuestionForm, q: Question, optionId: string): QuestionForm {
  const current = chosen(form, q);
  const next =
    q.multiple === true
      ? current.includes(optionId)
        ? current.filter((id) => id !== optionId)
        : [...current, optionId]
      : [optionId];
  return { ...form, choices: { ...form.choices, [q.id]: next }, skipped: unskip(form, q) };
}

export function withNote(form: QuestionForm, q: Question, text: string): QuestionForm {
  return { ...form, notes: { ...form.notes, [q.id]: text }, skipped: unskip(form, q) };
}

export function skip(form: QuestionForm, q: Question): QuestionForm {
  return canSkip(q) ? { ...form, skipped: { ...form.skipped, [q.id]: true } } : form;
}

export function isSkipped(form: QuestionForm, q: Question): boolean {
  return form.skipped[q.id] === true;
}

/** La respuesta de una pregunta tal como se enviará (undefined = sin respuesta). */
export function answerOf(form: QuestionForm, q: Question): QuestionAnswer | undefined {
  if (q.decided != null || isSkipped(form, q)) return undefined;
  const note = (form.notes[q.id] ?? "").trim();
  let options = chosen(form, q);
  if (note === "") options = options.filter((id) => id !== OTHER_OPTION_ID);
  if (options.length === 0 && note === "") return undefined;
  return { options, note };
}

/** Una clave (★) sin respuesta: no deja seguir ni enviar (no se puede saltar, ni con Next). */
export function needsAnswer(form: QuestionForm, q: Question): boolean {
  return q.key === true && q.decided == null && answerOf(form, q) == null;
}

/** Todo para un solo `questions.answer`. */
export function formAnswers(set: QuestionSet, form: QuestionForm): Record<string, QuestionAnswer> {
  const out: Record<string, QuestionAnswer> = {};
  for (const q of set.questions) {
    const a = answerOf(form, q);
    if (a) out[q.id] = a;
  }
  return out;
}
