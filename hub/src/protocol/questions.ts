import { z } from "zod";

/** Id reservado de la opción «Otra»: la respuesta es la nota. La app la añade sola a toda pregunta con opciones. */
export const OTHER_OPTION_ID = "other";

export const QuestionOption = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  detail: z.string().optional(),
  /** La propuesta: va primera y la app la trae marcada. */
  recommended: z.boolean().optional(),
});
export type QuestionOption = z.infer<typeof QuestionOption>;

/** Una pregunta (docs/features/clarify.md). Sin opciones es abierta; con `decided` solo se muestra. */
export const Question = z.object({
  /** Estable: es la clave de la respuesta. */
  id: z.string().min(1),
  title: z.string().min(1),
  group: z.string().optional(),
  /** Etiqueta corta (la `header` de AskUserQuestion). */
  header: z.string().optional(),
  /** Evidencia y contexto; admite saltos de línea y `código`. */
  context: z.string().optional(),
  /** Cambia el diseño (★). */
  key: z.boolean().optional(),
  multiple: z.boolean().optional(),
  options: z.array(QuestionOption),
  decided: z.string().optional(),
});
export type Question = z.infer<typeof Question>;

/** Respuesta a una pregunta: ids de opción (puede incluir `other`) y nota libre. */
export const QuestionAnswer = z.object({ options: z.array(z.string()), note: z.string().default("") });
export type QuestionAnswer = z.infer<typeof QuestionAnswer>;

export const QuestionSetStatus = z.enum(["pending", "answered", "expired"]);
export type QuestionSetStatus = z.infer<typeof QuestionSetStatus>;

/** `ask`: AskUserQuestion de Claude. `clarify`: la herramienta del hub, sin tope de preguntas. */
export const QuestionSource = z.enum(["ask", "clarify"]);

export const QuestionSet = z.object({
  id: z.string(),
  sessionId: z.string(),
  personaId: z.string(),
  source: QuestionSource,
  /** El tool_use que lo abrió, para pintarlo en su sitio del chat. */
  toolUseId: z.string().optional(),
  title: z.string().optional(),
  subtitle: z.string().optional(),
  questions: z.array(Question).min(1),
  status: QuestionSetStatus,
  /** Por id de pregunta; null mientras está pendiente. */
  answers: z.record(z.string(), QuestionAnswer).nullable(),
  createdAt: z.number(),
  resolvedAt: z.number().nullable(),
});
export type QuestionSet = z.infer<typeof QuestionSet>;

/** Lo que abre quien pregunta; el resto lo pone el hub. */
export type QuestionDraft = Pick<QuestionSet, "source" | "toolUseId" | "title" | "subtitle" | "questions">;
export type QuestionAnswers = Record<string, QuestionAnswer>;

export const QuestionMessages = {
  /** Sets de preguntas (todas las sesiones si no se indica), del más nuevo al más viejo. */
  "questions.list": z.object({ sessionId: z.string().optional(), status: QuestionSetStatus.optional() }),
  /** Responde todas las preguntas de un set a la vez. */
  "questions.answer": z.object({ setId: z.string().min(1), answers: z.record(z.string(), QuestionAnswer) }),
} as const;
