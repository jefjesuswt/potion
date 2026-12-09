import { z } from "zod";
import type { CommandContext } from "../../api/router.ts";
import { ClientMessages, type Card, type ClientMessageType, type EvalResult, type SessionSummary } from "../../protocol/index.ts";
import type { Dispatch, ToolDef } from "../hub-toolset.ts";

/** Lo que el agente ve de una tarjeta: lo justo para decidir, no el documento entero (ahorra tokens). */
const compactCard = (c: Card) => ({ id: c.id, title: c.title, status: c.status, blockedReason: c.blockedReason, owner: c.ownerSessionId });

/** Herramientas MCP de tablero, harness, revisión, veredictos, evals y artefactos. */
export function boardTools(dispatch: Dispatch): ToolDef[] {
  const card = async (type: ClientMessageType, payload: unknown, ctx: CommandContext) => compactCard((await dispatch(type, payload, ctx)) as Card);

  return [
    {
      name: "board_get",
      description: "Tarjetas del tablero (resumidas). Sin projectDir, todas.",
      group: "coordinar",
      hint: "lee tarjetas",
      input: { projectDir: z.string().optional() },
      run: async (a, _h, ctx) => ((await dispatch("board.get", a, ctx)) as Card[]).map(compactCard),
    },
    {
      name: "card_create",
      description: "Crea una tarjeta en backlog.",
      group: "coordinar",
      hint: "crea",
      input: { title: z.string().min(1), body: z.string().default(""), feature: z.string().optional(), projectDir: z.string().optional() },
      run: (a, host, ctx) => card("card.create", { ...a, projectDir: (a.projectDir as string | undefined) ?? host.projectDir }, ctx),
    },
    {
      name: "card_move",
      description: "Mueve una tarjeta. Las reglas del tablero se aplican: p. ej. no puedes verificar tu propio trabajo.",
      group: "coordinar",
      hint: "mueve",
      input: ClientMessages["card.move"].shape,
      run: (a, _h, ctx) => card("card.move", a, ctx),
    },
    {
      name: "card_archive",
      description: "Archiva una tarjeta en done, blocked o backlog (descartar una abandonada). Nunca in_progress ni review.",
      group: "coordinar",
      hint: "archiva",
      input: ClientMessages["card.archive"].shape,
      run: (a, _h, ctx) => card("card.archive", a, ctx),
    },
    {
      name: "card_assign",
      description: "Asigna el owner (sesión que hace el trabajo) y/o las personas de una tarjeta.",
      group: "coordinar",
      hint: "asigna",
      input: ClientMessages["card.assign"].shape,
      run: (a, _h, ctx) => card("card.assign", a, ctx),
    },
    {
      name: "card_comment",
      description: "Comenta en una tarjeta.",
      group: "coordinar",
      hint: "comenta",
      input: ClientMessages["card.comment"].shape,
      run: (a, _h, ctx) => card("card.comment", a, ctx),
    },
    {
      name: "evidence_attach",
      description: "Adjunta evidencia (test, captura, video, log, traza) a una tarjeta. La ruta debe existir.",
      group: "coordinar",
      hint: "adjunta evidencia",
      input: ClientMessages["evidence.attach"].shape,
      run: (a, _h, ctx) => card("evidence.attach", a, ctx),
    },
    {
      name: "harness_run",
      description:
        "Prueba los gates de verificación de un proyecto (.potion/harness.json, docs/decisions/0024): el harness que pases o, sin él, el guardado. Devuelve cada gate con su estado, duración y, si falló, el final de su salida. No toca tarjetas.",
      group: "coordinar",
      hint: "prueba gates",
      input: { harness: ClientMessages["harness.run"].shape.harness, projectDir: z.string().optional() },
      run: (a, host, ctx) => dispatch("harness.run", { ...a, projectDir: (a.projectDir as string | undefined) ?? host.projectDir }, ctx),
    },
    {
      name: "harness_save",
      description:
        'Valida y guarda .potion/harness.json en el proyecto. Formato: {"gates":[{"name":"tests","run":"bun test","cwd":"hub","timeoutSec":600,"on":["turn","review"]}]}. "run" es una cadena (shell) o una lista de argumentos. "on" (opcional, por defecto ["review"]): con "turn" corre también al acabar cada turno del worker; ponlo solo en los rápidos (typecheck, unit). Pruébalo antes con harness_run.',
      group: "coordinar",
      hint: "guarda gates",
      input: { harness: ClientMessages["harness.save"].shape.harness, projectDir: z.string().optional() },
      run: (a, host, ctx) => dispatch("harness.save", { ...a, projectDir: (a.projectDir as string | undefined) ?? host.projectDir }, ctx),
    },
    {
      name: "card_review",
      description:
        "Pide a una persona revisora (también de opencode, sin herramientas del hub) que revise una tarjeta en review. Lanza su sesión; su veredicto llega solo a la tarjeta.",
      group: "coordinar",
      hint: "pide revisión",
      input: ClientMessages["card.review"].shape,
      run: async (a, _h, ctx) => {
        const s = (await dispatch("card.review", a, ctx)) as SessionSummary;
        return { sessionId: s.id, state: s.state };
      },
    },
    {
      name: "verdict_submit",
      description: "Da un veredicto PASS, FAIL o BLOCKED sobre una tarjeta, apoyado en ids de evidencia.",
      group: "coordinar",
      hint: "da veredicto",
      input: ClientMessages["verdict.submit"].shape,
      run: (a, _h, ctx) => card("verdict.submit", a, ctx),
    },
    {
      name: "eval_run",
      description:
        "Compara a ciegas dos variantes de soul.md para una persona con una tarea y una rúbrica (docs/decisions/0034). Devuelve ganador, notas (0–10) y el motivo del juez para cada variante.",
      group: "equipo",
      hint: "evalúa soul",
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
      group: "usuario",
      hint: "publica una página",
      input: { name: ClientMessages["artifact.publish"].shape.name, title: z.string().max(120).optional(), entry: z.string().min(1), assets: z.array(z.string()).default([]) },
      run: async (a, host, ctx) => {
        const r = (await dispatch("artifact.publish", { ...a, projectDir: host.projectDir }, ctx)) as { artifact: { name: string; latest: number }; url: string };
        return { name: r.artifact.name, version: r.artifact.latest, url: r.url };
      },
    },
  ];
}
