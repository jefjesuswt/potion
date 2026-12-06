import { z } from "zod";
import type { ToolDef } from "../coordinator/hub-toolset.ts";
import { CrewPhase } from "../protocol/index.ts";
import type { HubToolCall } from "../runtime/agent-runtime.ts";
import type { Caller, CrewTracker } from "./crew-tracker.ts";

/** Lo que el modelo pide no es una garantía: lo que pueden dibujar la barra y el panel se acota aquí. */
const MAX_TITLE = 120;
const MAX_TASKS = 50;
const MAX_AFTER = 20;
const MAX_NOTE = 80;
/** El mensaje del modelo con la llamada puede llegar un poco después que la llamada misma. */
const CALLER_WAIT_MS = 600;

const ProgressInput = {
  title: z.string().max(MAX_TITLE).optional().describe("Título corto del trabajo."),
  phase: CrewPhase.optional().describe("Fase: plan, design, delegate, review o close."),
  total: z.number().int().min(0).max(MAX_TASKS).optional().describe("Tareas planeadas (por defecto, las de `tasks`)."),
  done: z.number().int().min(0).max(MAX_TASKS).optional().describe("Tareas aceptadas como hechas."),
  finished: z.boolean().optional().describe("true cuando el trabajo entero terminó."),
  tasks: z
    .array(z.object({ title: z.string().max(MAX_TITLE), after: z.array(z.number().int().min(1)).max(MAX_AFTER).optional() }))
    .max(MAX_TASKS)
    .optional()
    .describe("Las tareas planeadas, en orden. `after`: números (desde 1) de las tareas de las que depende."),
};

const StepInput = {
  done: z.number().int().min(0).max(50).describe("Pasos terminados."),
  total: z.number().int().min(1).max(50).describe("Pasos de tu plan (3 a 8)."),
  note: z.string().max(MAX_NOTE).optional().describe("Unas palabras sobre el paso actual."),
};

export const CREW_TOOLS = ["progress", "step"];

/** `progress` (solo el agente principal) y `step` (solo subagentes): docs/features/plan-y-subagentes.md. */
export function crewTools(crew: CrewTracker): ToolDef[] {
  return [
    {
      name: "progress",
      description:
        "Informa al usuario del plan de un trabajo de varios pasos: título, fase (plan, design, delegate, review, close), tareas planeadas y cuántas están hechas. Solo dibuja una barra de progreso en la app. Llámala al planear y cada vez que una tarea quede aceptada; finished: true al terminar. Cada llamada cambia solo lo que pases.",
      group: "usuario",
      hint: "plan y fase",
      input: ProgressInput,
      run: async (a, host, _ctx, call) => {
        const who = await callerOf(crew, host.sessionId, call);
        if (who.kind === "agent") return "ignored: only the main agent reports progress";
        const p = z.object(ProgressInput).parse(a);
        const tasks = p.tasks?.map((t) => ({ title: t.title, after: t.after ?? [] }));
        const plan = crew.reportPlan(host.sessionId, { ...p, tasks });
        return `ok: ${plan.done}/${plan.total} (${plan.phase})${plan.finished ? ", finished" : ""}`;
      },
    },
    {
      name: "step",
      description:
        "Si eres un subagente: informa de tus pasos para la barra de la app. Antes de empezar, llámala con total (tu plan en 3 a 8 pasos) y done: 0; después, con done y una nota de pocas palabras al terminar cada paso.",
      group: "usuario",
      hint: "pasos del subagente",
      input: StepInput,
      run: async (a, host, _ctx, call) => {
        const who = await callerOf(crew, host.sessionId, call);
        const step = z.object(StepInput).parse(a);
        if (who.kind === "main") return "ignored: only subagents report steps";
        if (who.kind === "agent") return crew.reportStep(host.sessionId, who.parentToolUseId, step) ? "ok" : "ignored: unknown subagent";
        // Sin saber quién llama: si solo hay un subagente en marcha, es él.
        const running = crew.running(host.sessionId);
        if (running.length === 1 && running[0].toolUseId && crew.reportStep(host.sessionId, running[0].toolUseId, step)) return "ok";
        return "ignored: couldn't tell which subagent called";
      },
    },
  ];
}

async function callerOf(crew: CrewTracker, sessionId: string, call?: HubToolCall): Promise<Caller> {
  const deadline = Date.now() + CALLER_WAIT_MS;
  for (;;) {
    const who = crew.callerOf(sessionId, call?.toolUseId);
    if (who.kind !== "unknown" || !call?.toolUseId || Date.now() >= deadline) return who;
    await Bun.sleep(30);
  }
}
