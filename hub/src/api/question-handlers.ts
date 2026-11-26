import type { QuestionBroker } from "../questions/question-broker.ts";
import { ApiError, type HandlerMap } from "./router.ts";

/** Handlers de las preguntas del agente. Solo el usuario las responde: un agente no contesta por él. */
export const questionHandlers = (questions: QuestionBroker): HandlerMap => ({
  "questions.list": (filter) => questions.list(filter),
  "questions.answer": ({ setId, answers }, ctx) => {
    if (ctx.actor.kind !== "human") throw new ApiError("forbidden", "Only the user can answer questions.");
    return questions.answer(setId, answers);
  },
});
