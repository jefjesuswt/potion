import { z } from "zod";
import { OTHER_OPTION_ID, type Question, type QuestionAnswers, type QuestionDraft } from "../protocol/index.ts";
import { DomainError } from "../shared/domain-error.ts";
import { openQuestions } from "./question-answers.ts";

/** Id de «Otra» en la salida de la herramienta, como en la skill clarify-artifact. */
const OTRA = "otra";
const LETTERS = "abcd";

/** Entrada de la herramienta `clarify`: el mismo JSON que la skill clarify-artifact (claves en español). */
export const ClarifyInput = {
  titulo: z.string().optional().describe("Título del formulario"),
  subtitulo: z.string().optional().describe("Instrucción corta para el usuario"),
  preguntas: z
    .array(
      z.object({
        id: z.string().min(1).describe("Estable (Q1, Q2b…): es la clave de la respuesta. Nunca reutilices un id para otra pregunta."),
        titulo: z.string().min(1),
        grupo: z.string().optional().describe("Sección, p. ej. «A. Alcance»"),
        contexto: z.string().optional().describe("Evidencia (`archivo:línea`) y contexto; admite saltos de línea y `código`"),
        clave: z.boolean().optional().describe("Cambia el diseño (★)"),
        multiple: z.boolean().optional().describe("Casillas en vez de una sola opción"),
        opciones: z
          .array(
            z.object({
              id: z.string().min(1).optional(),
              texto: z.string().min(1),
              detalle: z.string().optional(),
              recomendada: z.boolean().optional(),
            }),
          )
          .default([])
          .describe("2 a 4; la recomendada primera. [] = pregunta abierta. No pongas «Otra»: la app la añade."),
        decidida: z.string().optional().describe("Qué se decidió y cuándo: se muestra sin opciones"),
      }),
    )
    .min(1),
};

type ClarifyArgs = z.infer<z.ZodObject<typeof ClarifyInput>>;

/** Convierte la entrada de la herramienta en un set del protocolo, con las reglas de la skill. */
export function clarifyDraft(args: ClarifyArgs, toolUseId?: string): QuestionDraft {
  const ids = new Set<string>();
  const questions: Question[] = args.preguntas.map((p) => {
    if (ids.has(p.id)) throw new DomainError("invalid", `Pregunta repetida: "${p.id}".`);
    ids.add(p.id);
    const opciones = p.opciones ?? [];
    const n = opciones.length;
    if (!p.decidida && (n === 1 || n > 4)) throw new DomainError("invalid", `"${p.id}": 2 a 4 opciones, o [] para una pregunta abierta.`);
    const options = opciones.map((o, i) => {
      const id = o.id ?? LETTERS[i]!;
      if (id === OTRA || id === OTHER_OPTION_ID) throw new DomainError("invalid", `"${p.id}": el id "${id}" está reservado para «Otra».`);
      return { id, text: o.texto, detail: o.detalle, recommended: o.recomendada || undefined };
    });
    // La propuesta va primera.
    options.sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended));
    return {
      id: p.id,
      title: p.titulo,
      group: p.grupo,
      context: p.contexto,
      key: p.clave || undefined,
      multiple: p.multiple || undefined,
      options: p.decidida ? [] : options,
      decided: p.decidida,
    };
  });
  return { source: "clarify", toolUseId, title: args.titulo, subtitle: args.subtitulo, questions };
}

/**
 * Salida de la herramienta: `{ id: { opcion, texto, nota } }`, o `{ opciones, textos, nota }` si es múltiple.
 * El texto va junto al id para que el agente no tenga que adivinar qué era "a" o "b".
 * «Otra» sale como id "otra" y texto "Otra": la respuesta es la nota.
 */
export function clarifyResult(draft: Pick<QuestionDraft, "questions">, answers: QuestionAnswers): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const q of openQuestions(draft)) {
    const a = answers[q.id];
    const chosen = a?.options ?? [];
    const ids = chosen.map((o) => (o === OTHER_OPTION_ID ? OTRA : o));
    const texts = chosen.map((o) => (o === OTHER_OPTION_ID ? "Otra" : (q.options.find((opt) => opt.id === o)?.text ?? o)));
    const nota = a?.note ?? "";
    if (q.options.length === 0) out[q.id] = { nota };
    else if (q.multiple) out[q.id] = { opciones: ids, textos: texts, nota };
    else out[q.id] = { opcion: ids[0] ?? null, texto: texts[0] ?? null, nota };
  }
  return out;
}
