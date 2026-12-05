import type { HubBus } from "../hub-events.ts";
import type { CrewAgent, CrewPhase, CrewPlan, CrewTask, SessionCrew } from "../protocol/index.ts";
import type { CrewEvent } from "../runtime/agent-runtime.ts";

/** Quién hizo una llamada a herramienta: el agente principal, un subagente (por su tool_use de `Agent`) o no se sabe. */
export type Caller = { kind: "main" } | { kind: "agent"; parentToolUseId: string } | { kind: "unknown" };

export type PlanPatch = Partial<{ title: string; phase: CrewPhase; total: number; done: number; finished: boolean; tasks: CrewTask[] }>;
export type StepPatch = { done: number; total: number; note?: string };

type SessionState = {
  plan: CrewPlan | null;
  agents: Map<string, CrewAgent>;
  /** tool_use id de cada llamada vista → el tool_use del `Agent` que la hizo (null: el agente principal). */
  callers: Map<string, string | null>;
};

const MAX_CALLERS = 2000;

/**
 * Plan y subagentes de cada sesión (docs/features/plan-y-subagentes.md). Vive en memoria; cada cambio
 * se avisa con `session.crew` y la lista entera.
 */
export class CrewTracker {
  private readonly sessions = new Map<string, SessionState>();

  constructor(
    private readonly bus: Pick<HubBus, "emit">,
    private readonly now: () => number = Date.now,
  ) {}

  get(sessionId: string): SessionCrew {
    const s = this.sessions.get(sessionId);
    return { sessionId, plan: s?.plan ?? null, agents: s ? sorted(s.agents) : [] };
  }

  /** Lo que informa el runtime. Los mensajes del modelo solo avisan si cambian algo visible. */
  apply(sessionId: string, e: CrewEvent): void {
    const s = this.state(sessionId);
    switch (e.kind) {
      case "frame": {
        for (const id of e.toolUseIds) s.callers.set(id, e.parentToolUseId);
        trim(s.callers);
        if (!e.parentToolUseId) return;
        const agent = [...s.agents.values()].find((a) => a.toolUseId === e.parentToolUseId);
        if (!agent) return;
        const next = { ...agent, model: e.model ?? agent.model, contextTokens: e.contextTokens ?? agent.contextTokens };
        if (next.model === agent.model && next.contextTokens === agent.contextTokens) return;
        s.agents.set(agent.id, next);
        break;
      }
      case "agent_started":
        s.agents.set(e.taskId, {
          id: e.taskId, toolUseId: e.toolUseId, type: e.type, description: e.description, status: "running", depth: e.depth,
          contextTokens: 0, tokens: 0, toolUses: 0, durationMs: 0, startedAt: this.now(),
        });
        break;
      case "agent_progress":
        if (!this.patch(s, e.taskId, { tokens: e.tokens, toolUses: e.toolUses, durationMs: e.durationMs, lastTool: e.lastTool, summary: e.summary ?? undefined })) return;
        break;
      case "agent_ended": {
        const a = s.agents.get(e.taskId);
        if (!a) return;
        s.agents.set(e.taskId, {
          ...a, status: e.status, endedAt: a.endedAt ?? this.now(), summary: e.summary ?? a.summary,
          tokens: e.tokens ?? a.tokens, toolUses: e.toolUses ?? a.toolUses, durationMs: e.durationMs ?? a.durationMs,
        });
        break;
      }
    }
    this.emit(sessionId);
  }

  /** Quién hizo la llamada `toolUseId`, según los mensajes del modelo vistos. */
  callerOf(sessionId: string, toolUseId: string | undefined): Caller {
    const s = this.sessions.get(sessionId);
    if (!toolUseId || !s?.callers.has(toolUseId)) return { kind: "unknown" };
    const parent = s.callers.get(toolUseId);
    return parent ? { kind: "agent", parentToolUseId: parent } : { kind: "main" };
  }

  /** Los subagentes en marcha de la sesión. */
  running(sessionId: string): CrewAgent[] {
    return this.get(sessionId).agents.filter((a) => a.status === "running");
  }

  /** `progress`: cambia lo que llega del plan y deja lo demás. */
  reportPlan(sessionId: string, p: PlanPatch): CrewPlan {
    const s = this.state(sessionId);
    const prev = s.plan ?? { title: "", phase: "plan" as const, total: 0, done: 0, finished: false, tasks: [], updatedAt: 0 };
    const tasks = p.tasks ?? prev.tasks;
    const total = p.total ?? (p.tasks ? tasks.length : prev.total);
    const plan: CrewPlan = {
      title: p.title ?? prev.title, phase: p.phase ?? prev.phase, total, done: Math.min(p.done ?? prev.done, total || Infinity),
      finished: p.finished ?? prev.finished, tasks, updatedAt: this.now(),
    };
    s.plan = plan;
    this.emit(sessionId);
    return plan;
  }

  /** `step`: los pasos de un subagente, por el tool_use de su `Agent`. false si no hay tal subagente. */
  reportStep(sessionId: string, parentToolUseId: string, step: StepPatch): boolean {
    const s = this.state(sessionId);
    const agent = [...s.agents.values()].find((a) => a.toolUseId === parentToolUseId);
    if (!agent) return false;
    s.agents.set(agent.id, { ...agent, stepDone: Math.min(step.done, step.total), stepTotal: step.total, stepNote: step.note ?? agent.stepNote });
    this.emit(sessionId);
    return true;
  }

  private patch(s: SessionState, taskId: string, fields: Partial<CrewAgent>): boolean {
    const a = s.agents.get(taskId);
    if (!a) return false;
    s.agents.set(taskId, { ...a, ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) });
    return true;
  }

  private state(sessionId: string): SessionState {
    let s = this.sessions.get(sessionId);
    if (!s) this.sessions.set(sessionId, (s = { plan: null, agents: new Map(), callers: new Map() }));
    return s;
  }

  private emit(sessionId: string): void {
    this.bus.emit("session.crew", this.get(sessionId));
  }
}

const sorted = (agents: Map<string, CrewAgent>) => [...agents.values()].sort((a, b) => a.startedAt - b.startedAt);

/** Los tool_use ids viejos ya no se van a consultar: se guarda una ventana, no la sesión entera. */
function trim(callers: Map<string, string | null>): void {
  while (callers.size > MAX_CALLERS) callers.delete(callers.keys().next().value as string);
}
