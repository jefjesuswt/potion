import { z } from "zod";
import type { ToolDef } from "../coordinator/hub-toolset.ts";
import type { QuestionBroker } from "./question-broker.ts";
import { ClarifyInput, clarifyDraft, clarifyResult } from "./clarify-input.ts";

/** Herramientas del hub que recibe todo rol, esté o no en su `hubTools`. */
export const UNIVERSAL_HUB_TOOLS = ["clarify"];

/** `clarify`: preguntas al usuario sin el tope de 4 de AskUserQuestion; espera a que conteste (docs/decisions/0041). */
export const clarifyTool = (questions: Pick<QuestionBroker, "ask">): ToolDef => ({
  name: "clarify",
  description:
    "Pregunta al usuario y espera su respuesta en un formulario de la app, sin límite de preguntas. Úsala cuando tengas más de 4 preguntas o necesites grupos, contexto, preguntas abiertas (opciones: []) o ya decididas (decidida). 2 a 4 opciones por pregunta, la recomendada primera con recomendada: true; la app añade «Otra» con nota. Devuelve { id: { opcion, texto, nota } } (o { opciones, textos, nota } si es múltiple); \"otra\" significa que la respuesta es la nota. El usuario puede saltar las preguntas no clave: una saltada llega con opcion null (opciones []) y nota vacía.",
  group: "usuario",
  hint: "pregunta y espera",
  input: ClarifyInput,
  run: async (a, host, _ctx, call) => {
    const draft = clarifyDraft(z.object(ClarifyInput).parse(a), call?.toolUseId);
    const answers = await questions.ask(host.sessionId, host.personaId, draft, call?.signal);
    if (!answers) return { cancelado: true, motivo: "La llamada se canceló antes de la respuesta; si el usuario responde después, te llegará como mensaje." };
    return clarifyResult(draft, answers);
  },
});
