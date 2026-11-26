import { OTHER_OPTION_ID, type Question, type QuestionAnswer, type QuestionAnswers, type QuestionSet } from "../protocol/index.ts";
import { DomainError } from "../shared/domain-error.ts";

/** Las preguntas que se responden (las decididas solo se muestran). */
export const openQuestions = (set: Pick<QuestionSet, "questions">): Question[] => set.questions.filter((q) => !q.decided);

/**
 * Comprueba y normaliza las respuestas: solo preguntas abiertas del set, opciones que existen,
 * una sola si no es múltiple y nota obligatoria con «Otra». Las preguntas sin responder se omiten.
 */
export function normalizeAnswers(set: QuestionSet, answers: QuestionAnswers): QuestionAnswers {
  const byId = new Map(openQuestions(set).map((q) => [q.id, q]));
  const out: QuestionAnswers = {};
  for (const [id, raw] of Object.entries(answers)) {
    const q = byId.get(id);
    if (!q) throw new DomainError("invalid", `"${id}" is not an open question of this set.`);
    const answer = normalizeOne(q, raw);
    if (answer.options.length || answer.note) out[id] = answer;
  }
  return out;
}

function normalizeOne(q: Question, raw: QuestionAnswer): QuestionAnswer {
  const note = raw.note.trim();
  const options = [...new Set(raw.options)];
  if (q.options.length === 0 && options.length) throw new DomainError("invalid", `"${q.id}" is an open question: answer with a note.`);
  const valid = new Set([...q.options.map((o) => o.id), OTHER_OPTION_ID]);
  const unknown = options.find((o) => !valid.has(o));
  if (unknown) throw new DomainError("invalid", `"${unknown}" is not an option of "${q.id}".`);
  if (!q.multiple && options.length > 1) throw new DomainError("invalid", `"${q.id}" takes a single option.`);
  if (options.includes(OTHER_OPTION_ID) && !note) throw new DomainError("invalid", `"${q.id}": "Other" needs the answer in the note.`);
  return { options, note };
}

/** Las respuestas en texto, para el agente cuando nadie espera la herramienta (p. ej. tras reiniciar el hub). */
export function answersMessage(set: QuestionSet): string {
  const lines = openQuestions(set).map((q) => {
    const a = set.answers?.[q.id];
    if (!a) return `- ${q.id}: (sin respuesta)`;
    const chosen = a.options.filter((o) => o !== OTHER_OPTION_ID).map((o) => q.options.find((x) => x.id === o)?.text ?? o);
    const parts = [chosen.join(" + "), a.note].filter(Boolean);
    return `- ${q.id}: ${parts.join(" — ")}`;
  });
  return [`El usuario respondió tus preguntas${set.title ? ` («${set.title}»)` : ""} (set ${set.id}):`, ...lines].join("\n");
}
