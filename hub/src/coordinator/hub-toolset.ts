import { z, type ZodRawShape } from "zod";
import type { CommandContext } from "../api/router.ts";
import { ClientMessages, type Card, type ClientMessageType, type SessionSummary } from "../protocol/index.ts";
import type { HubTool } from "../runtime/agent-runtime.ts";
import type { SessionQueries } from "../sessions/session-queries.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { WorktreeManager } from "../workspace/worktree-manager.ts";

/** La sesión dueña de las herramientas. Su identidad sale de aquí, nunca de los argumentos del agente. */
export type ToolHost = { sessionId: string; personaId: string; projectDir: string };

export type Dispatch = (type: ClientMessageType, payload: unknown, ctx: CommandContext) => Promise<unknown>;

export type HubToolsetDeps = {
  /** El Router: las herramientas son adaptadores sobre sus comandos (misma validación, reglas y contrato). */
  dispatch: Dispatch;
  queries: SessionQueries;
  worktrees: WorktreeManager;
  newId?: () => string;
};

type ToolDef = {
  name: string;
  description: string;
  input: ZodRawShape;
  run(args: Record<string, unknown>, host: ToolHost, ctx: CommandContext): Promise<unknown>;
};

const BRIEF_MAX = 4_000;

/** Lo que el agente ve de una tarjeta: lo justo para decidir, no el documento entero (ahorra tokens). */
const compactCard = (c: Card) => ({ id: c.id, title: c.title, status: c.status, blockedReason: c.blockedReason, owner: c.ownerSessionId });

/**
 * Catálogo de herramientas del hub para los agentes (MCP "potion"). Cada rol recibe solo las suyas.
 */
export class HubToolset {
  private readonly defs: ToolDef[];

  constructor(private readonly d: HubToolsetDeps) {
    this.defs = this.catalog();
  }

  get names(): string[] {
    return this.defs.map((t) => t.name);
  }

  forSession(host: ToolHost, allowed: string[]): HubTool[] {
    const ctx: CommandContext = { actor: { kind: "session", sessionId: host.sessionId, personaId: host.personaId } };
    return this.defs
      .filter((t) => allowed.includes(t.name))
      .map((t) => ({
        name: t.name,
        description: t.description,
        input: t.input,
        run: async (args) => {
          try {
            return { text: JSON.stringify((await t.run(args, host, ctx)) ?? { ok: true }) };
          } catch (err) {
            if (err instanceof DomainError) return { text: `${err.code}: ${err.message}`, isError: true };
            console.error(`[hub-tools] ${t.name} falló`, err);
            return { text: "internal: error del hub", isError: true };
          }
        },
      }));
  }

  private catalog(): ToolDef[] {
    const { dispatch, queries, worktrees } = this.d;
    const newId = this.d.newId ?? (() => crypto.randomUUID());
    const card = async (type: ClientMessageType, payload: unknown, ctx: CommandContext) => compactCard((await dispatch(type, payload, ctx)) as Card);
    const myChildren = (host: ToolHost) => queries.list().filter((s) => s.parentSessionId === host.sessionId);

    return [
      {
        name: "personas_list",
        description: "Lista las personas del equipo (id, nombre, rol, modelo).",
        input: {},
        run: (_a, _h, ctx) => dispatch("personas.list", {}, ctx),
      },
      {
        name: "sessions_list",
        description: "Lista las sesiones que lanzaste tú, con su estado.",
        input: {},
        run: async (_a, host) => myChildren(host).map((s: SessionSummary) => ({ id: s.id, personaId: s.personaId, title: s.title, state: s.state })),
      },
      {
        name: "session_start",
        description:
          "Lanza una sesión de otra persona con un brief corto (apunta a archivos, no pegues contenido). Con worktree: true trabaja en su propia copia git.",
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
        input: { sessionId: z.string(), text: z.string().min(1), mode: z.enum(["steer", "queue", "interrupt"]).default("steer") },
        run: (a, _h, ctx) =>
          a.mode === "interrupt"
            ? dispatch("session.interrupt", { sessionId: a.sessionId, text: a.text }, ctx)
            : dispatch("session.send", { sessionId: a.sessionId, text: a.text, mode: a.mode }, ctx),
      },
      {
        name: "session_status",
        description: "Estado y último mensaje de una sesión que lanzaste (no el transcript).",
        input: { sessionId: z.string() },
        run: async (a, host) => {
          const s = myChildren(host).find((c) => c.id === a.sessionId);
          if (!s) throw new DomainError("forbidden", "Solo puedes consultar sesiones que lanzaste.");
          const tail = queries.history(s.id).slice(-30);
          const lastText = tail.findLast((e) => e.event.kind === "text")?.event;
          const lastEnd = tail.findLast((e) => e.event.kind === "turn_end")?.event;
          return {
            state: s.state,
            lastText: lastText?.kind === "text" ? lastText.text.slice(0, 600) : null,
            lastOutcome: lastEnd?.kind === "turn_end" ? lastEnd.outcome : null,
          };
        },
      },
      {
        name: "session_stop",
        description: "Detiene una sesión que lanzaste.",
        input: ClientMessages["session.stop"].shape,
        run: (a, _h, ctx) => dispatch("session.stop", a, ctx),
      },
      {
        name: "board_get",
        description: "Tarjetas del tablero (resumidas). Sin projectDir, todas.",
        input: { projectDir: z.string().optional() },
        run: async (a, _h, ctx) => ((await dispatch("board.get", a, ctx)) as Card[]).map(compactCard),
      },
      {
        name: "card_create",
        description: "Crea una tarjeta en backlog.",
        input: { title: z.string().min(1), body: z.string().default(""), feature: z.string().optional(), projectDir: z.string().optional() },
        run: (a, host, ctx) => card("card.create", { ...a, projectDir: (a.projectDir as string | undefined) ?? host.projectDir }, ctx),
      },
      {
        name: "card_move",
        description: "Mueve una tarjeta. Las reglas del tablero se aplican: p. ej. no puedes verificar tu propio trabajo.",
        input: ClientMessages["card.move"].shape,
        run: (a, _h, ctx) => card("card.move", a, ctx),
      },
      {
        name: "card_assign",
        description: "Asigna el owner (sesión que hace el trabajo) y/o las personas de una tarjeta.",
        input: ClientMessages["card.assign"].shape,
        run: (a, _h, ctx) => card("card.assign", a, ctx),
      },
      {
        name: "card_comment",
        description: "Comenta en una tarjeta.",
        input: ClientMessages["card.comment"].shape,
        run: (a, _h, ctx) => card("card.comment", a, ctx),
      },
      {
        name: "evidence_attach",
        description: "Adjunta evidencia (test, captura, video, log, traza) a una tarjeta. La ruta debe existir.",
        input: ClientMessages["evidence.attach"].shape,
        run: (a, _h, ctx) => card("evidence.attach", a, ctx),
      },
      {
        name: "verdict_submit",
        description: "Da un veredicto PASS, FAIL o BLOCKED sobre una tarjeta, apoyado en ids de evidencia.",
        input: ClientMessages["verdict.submit"].shape,
        run: (a, _h, ctx) => card("verdict.submit", a, ctx),
      },
    ];
  }
}
