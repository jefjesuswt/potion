import { z, type ZodRawShape } from "zod";
import type { CommandContext } from "../api/router.ts";
import { ClientMessages, MEMORY_MAX, USER_MAX, type Card, type ClientMessageType, type EvalResult, type PersonaProfile, type Routine, type SessionSummary } from "../protocol/index.ts";
import type { HubTool, HubToolCall } from "../runtime/agent-runtime.ts";
import type { QuestionBroker } from "../questions/question-broker.ts";
import { clarifyTool } from "../questions/clarify-tool.ts";
import type { SessionQueries } from "../sessions/session-queries.ts";
import { DomainError } from "../shared/domain-error.ts";
import { formatIssues } from "../shared/format-issues.ts";
import type { SearxngClient } from "../search/searxng-client.ts";
import type { WorktreeManager } from "../workspace/worktree-manager.ts";

/** La sesión dueña de las herramientas. Su identidad sale de aquí, nunca de los argumentos del agente. */
export type ToolHost = { sessionId: string; personaId: string; projectDir: string };

export type Dispatch = (type: ClientMessageType, payload: unknown, ctx: CommandContext) => Promise<unknown>;

export type HubToolsetDeps = {
  /** El Router: las herramientas son adaptadores sobre sus comandos (misma validación, reglas y contrato). */
  dispatch: Dispatch;
  queries: SessionQueries;
  worktrees: WorktreeManager;
  questions: Pick<QuestionBroker, "ask">;
  search: Pick<SearxngClient, "search">;
  newId?: () => string;
};

export type ToolDef = {
  name: string;
  description: string;
  input: ZodRawShape;
  run(args: Record<string, unknown>, host: ToolHost, ctx: CommandContext, call?: HubToolCall): Promise<unknown>;
};

const BRIEF_MAX = 4_000;
const WebSearchInput = {
  query: z.string().min(1).max(400),
  language: z.string().min(1).default("auto"),
  limit: z.number().int().min(1).max(10).default(5),
};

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
        run: async (args, call) => {
          try {
            return { text: JSON.stringify((await t.run(args, host, ctx, call)) ?? { ok: true }) };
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
      clarifyTool(this.d.questions),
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
        name: "harness_run",
        description:
          "Prueba los gates de verificación de un proyecto (.potion/harness.json, docs/decisions/0024): el harness que pases o, sin él, el guardado. Devuelve cada gate con su estado, duración y, si falló, el final de su salida. No toca tarjetas.",
        input: { harness: ClientMessages["harness.run"].shape.harness, projectDir: z.string().optional() },
        run: (a, host, ctx) => dispatch("harness.run", { ...a, projectDir: (a.projectDir as string | undefined) ?? host.projectDir }, ctx),
      },
      {
        name: "harness_save",
        description:
          'Valida y guarda .potion/harness.json en el proyecto. Formato: {"gates":[{"name":"tests","run":"bun test","cwd":"hub","timeoutSec":600,"on":["turn","review"]}]}. "run" es una cadena (shell) o una lista de argumentos. "on" (opcional, por defecto ["review"]): con "turn" corre también al acabar cada turno del worker; ponlo solo en los rápidos (typecheck, unit). Pruébalo antes con harness_run.',
        input: { harness: ClientMessages["harness.save"].shape.harness, projectDir: z.string().optional() },
        run: (a, host, ctx) => dispatch("harness.save", { ...a, projectDir: (a.projectDir as string | undefined) ?? host.projectDir }, ctx),
      },
      {
        name: "card_review",
        description:
          "Pide a una persona revisora (también de opencode, sin herramientas del hub) que revise una tarjeta en review. Lanza su sesión; su veredicto llega solo a la tarjeta.",
        input: ClientMessages["card.review"].shape,
        run: async (a, _h, ctx) => {
          const s = (await dispatch("card.review", a, ctx)) as SessionSummary;
          return { sessionId: s.id, state: s.state };
        },
      },
      {
        name: "memory_write",
        description: `Reescribe entera tu memoria (MEMORY.md), máximo ${MEMORY_MAX} caracteres: si no cabe, borra o resume lo menos útil.`,
        input: { content: z.string() },
        run: async (a, host, ctx) => {
          const profile = (await dispatch("persona.get", { personaId: host.personaId }, ctx)) as PersonaProfile;
          await dispatch("persona.save", { profile: { ...profile, memory: a.content }, create: false }, ctx);
          return { ok: true, chars: (a.content as string).length, max: MEMORY_MAX };
        },
      },
      {
        name: "user_profile_write",
        description: `Reescribe entero USER.md, el perfil del usuario que comparte todo el equipo (quién es, preferencias, hábitos), máximo ${USER_MAX} caracteres.`,
        input: { content: z.string() },
        run: async (a, _h, ctx) => {
          await dispatch("user.save", { text: a.content }, ctx);
          return { ok: true, chars: (a.content as string).length, max: USER_MAX };
        },
      },
      {
        name: "persona_get",
        description: "Perfil completo de una persona (también tú): persona.yaml, personalidad (soul) y memoria.",
        input: ClientMessages["persona.get"].shape,
        run: (a, _h, ctx) => dispatch("persona.get", a, ctx),
      },
      {
        name: "persona_save",
        description:
          "Crea (create: true) o reescribe una persona, también tú: rol, runtime, modelo, herramientas permitidas y negadas, personalidad (soul) y memoria. Lee antes su perfil con persona_get y cambia solo lo necesario.",
        input: ClientMessages["persona.save"].shape,
        run: (a, _h, ctx) => dispatch("persona.save", a, ctx),
      },
      {
        name: "verdict_submit",
        description: "Da un veredicto PASS, FAIL o BLOCKED sobre una tarjeta, apoyado en ids de evidencia.",
        input: ClientMessages["verdict.submit"].shape,
        run: (a, _h, ctx) => card("verdict.submit", a, ctx),
      },
      {
        name: "eval_run",
        description:
          "Compara a ciegas dos variantes de soul.md para una persona con una tarea y una rúbrica (docs/decisions/0034). Devuelve ganador, notas (0–10) y el motivo del juez para cada variante.",
        input: ClientMessages["evals.run"].shape,
        run: async (a, _h, ctx) => {
          const r = (await dispatch("evals.run", a, ctx)) as EvalResult;
          return {
            id: r.id,
            winner: r.winner,
            scores: r.scores.map((s) => ({ label: s.label, score: s.score, reason: s.reason, outcome: s.outcome })),
          };
        },
      },
      {
        name: "artifact_publish",
        description:
          "Publica una página web tuya como artefacto del proyecto (versión nueva en .potion/artifacts/<name>/v<N>/). entry: el HTML (ruta del proyecto); assets: archivos o carpetas que usa, relativos a la carpeta del HTML. Devuelve la URL: ábrela con navigate_page del navegador. Si el usuario ya la tenía abierta, se recarga sola.",
        input: { name: ClientMessages["artifact.publish"].shape.name, title: z.string().max(120).optional(), entry: z.string().min(1), assets: z.array(z.string()).default([]) },
        run: async (a, host, ctx) => {
          const r = (await dispatch("artifact.publish", { ...a, projectDir: host.projectDir }, ctx)) as { artifact: { name: string; latest: number }; url: string };
          return { name: r.artifact.name, version: r.artifact.latest, url: r.url };
        },
      },
      {
        name: "routines_list",
        description: "Lista las rutinas programadas (opcionalmente de una persona).",
        input: ClientMessages["routines.list"].shape,
        run: async (a, _h, ctx) => ((await dispatch("routines.list", a, ctx)) as Routine[]).map((r) => ({ id: r.id, name: r.name, personaId: r.personaId, enabled: r.enabled, nextRunAt: r.nextRunAt, lastStatus: r.lastStatus })),
      },
      {
        name: "routine_save",
        description: "Crea o actualiza una rutina programada (daily, weekly o interval en minutos).",
        input: ClientMessages["routine.save"].shape,
        run: (a, _h, ctx) => dispatch("routine.save", a, ctx),
      },
      {
        name: "routine_delete",
        description: "Borra una rutina programada y su historial.",
        input: ClientMessages["routine.delete"].shape,
        run: (a, _h, ctx) => dispatch("routine.delete", a, ctx),
      },
      {
        name: "routine_run",
        description: "Lanza ahora una rutina programada y devuelve su corrida.",
        input: ClientMessages["routine.run"].shape,
        run: (a, _h, ctx) => dispatch("routine.run", a, ctx),
      },
      {
        name: "web_search",
        description:
          "Search the web (local SearXNG). Use it instead of opening google.com in the shared browser. Returns title, url and snippet; open a result with the browser only if you need the full page.",
        input: WebSearchInput,
        run: (a, _h, _ctx, call) => {
          const parsed = z.object(WebSearchInput).safeParse(a);
          if (!parsed.success) throw new DomainError("invalid_payload", formatIssues(parsed.error));
          return this.d.search.search(parsed.data, call?.signal);
        },
      },
    ];
  }
}
