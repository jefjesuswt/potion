import { z } from "zod";
import { ClientMessages, type SessionSummary } from "../../protocol/index.ts";
import type { SessionQueries } from "../../sessions/session-queries.ts";
import { DomainError } from "../../shared/domain-error.ts";
import type { WorktreeManager } from "../../workspace/worktree-manager.ts";
import type { Dispatch, ToolDef, ToolHost } from "../hub-toolset.ts";

const BRIEF_MAX = 4_000;

export type SessionToolsDeps = {
  dispatch: Dispatch;
  queries: SessionQueries;
  worktrees: WorktreeManager;
  newId: () => string;
};

/** Herramientas MCP de personas y sesiones hijas del coordinador. */
export function sessionTools({ dispatch, queries, worktrees, newId }: SessionToolsDeps): ToolDef[] {
  const myChildren = (host: ToolHost) => queries.list().filter((s) => s.parentSessionId === host.sessionId);

  return [
    {
      name: "personas_list",
      description: "Lista las personas del equipo (id, nombre, rol, modelo).",
      group: "equipo",
      hint: "lista",
      input: {},
      run: (_a, _h, ctx) => dispatch("personas.list", {}, ctx),
    },
    {
      name: "sessions_list",
      description: "Lista las sesiones que lanzaste tú, con su estado.",
      group: "coordinar",
      hint: "tus sesiones",
      input: {},
      run: async (_a, host) => myChildren(host).map((s: SessionSummary) => ({
        id: s.id,
        personaId: s.personaId,
        title: s.title,
        state: s.state,
        stopReason: s.stopReason ?? null,
        stoppedAt: s.stoppedAt ?? null,
      })),
    },
    {
      name: "session_start",
      description:
        "Lanza una sesión de otra persona con un brief corto (apunta a archivos, no pegues contenido). Con worktree: true trabaja en su propia copia git.",
      group: "coordinar",
      hint: "lanza",
      input: {
        personaId: z.string(),
        brief: z.string().min(1).max(BRIEF_MAX),
        title: z.string().optional(),
        worktree: z.boolean().default(false),
        projectDir: z.string().optional().describe("Por defecto, tu proyecto"),
      },
      run: async (a, host, ctx) => {
        const base = (a.projectDir as string | undefined) ?? host.projectDir;
        const wt = a.worktree ? worktrees.create(base, newId()) : null;
        const s = (await dispatch("session.start", { personaId: a.personaId, projectDir: wt?.dir ?? base, title: a.title, text: a.brief }, ctx)) as SessionSummary;
        return { sessionId: s.id, state: s.state, projectDir: s.projectDir, branch: wt?.branch };
      },
    },
    {
      name: "session_send",
      description: "Habla con una sesión que lanzaste. steer: entra en su turno actual; queue: al terminar; interrupt: corta y le da el mensaje.",
      group: "coordinar",
      hint: "habla",
      input: { sessionId: z.string(), text: z.string().min(1), mode: z.enum(["steer", "queue", "interrupt"]).default("steer") },
      run: (a, _h, ctx) =>
        a.mode === "interrupt"
          ? dispatch("session.interrupt", { sessionId: a.sessionId, text: a.text }, ctx)
          : dispatch("session.send", { sessionId: a.sessionId, text: a.text, mode: a.mode }, ctx),
    },
    {
      name: "session_status",
      description: "Estado y último mensaje de una sesión que lanzaste (no el transcript).",
      group: "coordinar",
      hint: "estado",
      input: { sessionId: z.string() },
      run: async (a, host) => {
        const s = myChildren(host).find((c) => c.id === a.sessionId);
        if (!s) throw new DomainError("forbidden", "You can only check sessions you started.");
        const tail = queries.history(s.id).slice(-30);
        const lastText = tail.findLast((e) => e.event.kind === "text")?.event;
        const lastEnd = tail.findLast((e) => e.event.kind === "turn_end")?.event;
        return {
          state: s.state,
          stopReason: s.stopReason ?? null,
          stoppedAt: s.stoppedAt ?? null,
          lastText: lastText?.kind === "text" ? lastText.text.slice(0, 600) : null,
          lastOutcome: lastEnd?.kind === "turn_end" ? lastEnd.outcome : null,
        };
      },
    },
    {
      name: "session_stop",
      description: "Detiene una sesión que lanzaste.",
      group: "coordinar",
      hint: "detiene",
      input: ClientMessages["session.stop"].shape,
      run: (a, _h, ctx) => dispatch("session.stop", a, ctx),
    },
  ];
}
