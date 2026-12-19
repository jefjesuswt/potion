import { z } from "zod";
import { CardStatus, EvidenceKind, VerdictValue } from "./board.ts";
import { Harness } from "./harness.ts";
import { DebateMessages } from "./debate.ts";
import { PersonaProfile, UserProfile } from "./persona-config.ts";
import { SessionSettings } from "./session-settings.ts";
import { CommandMessages, TerminalMessages } from "./terminal.ts";
import { BrowserMessages } from "./browser.ts";
import { EvalMessages } from "./eval.ts";
import { RoutineMessages } from "./routine.ts";
import { MemoryMessages } from "./memory.ts";
import { PlanMessages } from "./plan.ts";
import { QuestionMessages } from "./questions.ts";
import { OriginClient, TurnOrigin, TurnSource } from "./turn-origin.ts";
import { SearchMessages } from "./search.ts";
import { LooseMessages } from "./loose.ts";
import { NodeMessages } from "./nodes.ts";
import { ConnectorMessages } from "./connectors.ts";
import { CrewMessages } from "./crew.ts";
import { DeployMessages } from "./deploy.ts";

/** Mensajes app → hub. Cada uno va en un sobre `{ type, id, payload }` y se responde con `ack` o `error`. */
export const ClientMessages = {
  hello: z.object({ token: z.string().min(1), lastSeq: z.number().int().nonnegative().optional(), client: OriginClient.optional() }),
  /** La app avisa si está en primer plano (sin push) o en segundo plano (con push). */
  "client.presence": z.object({ foreground: z.boolean() }),
  "personas.list": z.object({}),
  "sessions.list": z.object({ personaId: z.string().optional() }),
  "session.start": z.object({
    personaId: z.string(),
    /** Sin carpeta: sesión de solo chatear, en `~/.potion/chats`. */
    projectDir: z.string().optional(),
    title: z.string().optional(),
    text: z.string().optional(),
    /** Cómo llegó el texto: teclado o dictado por voz (0051 §3). Por defecto, teclado. */
    source: TurnSource.optional(),
    /** Nodo donde arrancar la sesión; ausente = máquina del principal. */
    nodeId: z.string().min(1).optional(),
    /** Solo lo pone el principal al reenviar por node.call; en el borde se sobrescribe con la conexión. */
    origin: TurnOrigin.optional(),
    /** Ids de `POST /attachments` con `draftId` (chat nuevo); el hub los mueve al cwd de la sesión. */
    attachments: z.array(z.string().uuid()).optional(),
    /** Chat nuevo con adjuntos: los subidos con este draft se mueven a la sesión (0051 §4). */
    draftId: z.string().uuid().optional(),
    /** Lo que no se indique sale de la persona. */
    ...SessionSettings.partial().shape,
  }),
  /** Cambia modelo, esfuerzo o modo de una sesión; si está viva, se aplica en el acto. */
  "session.configure": SessionSettings.partial().extend({ sessionId: z.string() }),
  /** Comandos de barra que esa sesión tiene disponibles (integrados, skills, plugins y comandos propios). */
  "session.commands": z.object({ sessionId: z.string() }),
  /** Modelos que se pueden elegir y sus niveles de esfuerzo. */
  "models.list": z.object({}),
  /** Lo usado con un runtime sin cuota propia (opencode) en las últimas 5 h y 7 días. */
  "runtime.usage": z.object({ runtime: z.string() }),
  /** Comandos de barra del runtime en esa carpeta, para el autocompletado del chat. */
  "runtime.commands": z.object({ runtime: z.string(), projectDir: z.string(), nodeId: z.string().min(1).optional() }),
  "session.send": z.object({
    sessionId: z.string(),
    text: z.string().min(1),
    /** steer: entra en el turno en curso (o abre uno si está libre). queue: espera al final del turno. */
    mode: z.enum(["steer", "queue"]).default("steer"),
    /** Cómo llegó el texto: teclado o dictado por voz (0051 §3). */
    source: TurnSource.optional(),
    /** Solo lo pone el principal al reenviar por node.call; en el borde se sobrescribe con la conexión. */
    origin: TurnOrigin.optional(),
    /** Ids de `POST /attachments` con `sessionId`; se rechazan los ajenos o de otra sesión. */
    attachments: z.array(z.string().uuid()).optional(),
  }),
  "session.interrupt": z.object({
    sessionId: z.string(),
    text: z.string().optional(),
    /** Cómo llegó el texto: teclado o dictado por voz (0051 §3). */
    source: TurnSource.optional(),
    /** Solo lo pone el principal al reenviar por node.call; en el borde se sobrescribe con la conexión. */
    origin: TurnOrigin.optional(),
    /** Sin `attachments` a propósito (0051 §4): para adjuntar con el agente ocupado se usa `session.send` con steer/queue. */
  }),
  "session.stop": z.object({ sessionId: z.string() }),
  "session.history": z.object({
    sessionId: z.string(),
    afterSeq: z.number().int().nonnegative().optional(),
    limit: z.number().int().positive().max(1000).optional(),
  }),
  /** Rama y archivos cambiados en la carpeta de la sesión (git). */
  "session.changes": z.object({ sessionId: z.string() }),
  /** Diff de un archivo de la carpeta de la sesión frente a HEAD. */
  "session.diff": z.object({ sessionId: z.string(), path: z.string().min(1) }),
  /** Índice de memoria de una persona (MEMORY.md). */
  "persona.memory": z.object({ personaId: z.string() }),
  /** Perfil completo de una persona, para editarlo. */
  "persona.get": z.object({ personaId: z.string() }),
  /** Crea (create) o reescribe una persona: persona.yaml, soul.md y memory/MEMORY.md. */
  "persona.save": z.object({ profile: PersonaProfile, create: z.boolean().default(false) }),
  /** USER.md, el perfil del usuario que comparten todas las personas. */
  "user.get": z.object({}),
  "user.save": UserProfile,
  "permissions.list": z.object({}),
  "permission.respond": z.object({
    requestId: z.string(),
    decision: z.enum(["allow", "deny"]),
    message: z.string().optional(),
    remember: z.boolean().optional(),
  }),
  /** Manda un aviso de prueba por el transporte activo aunque la app esté abierta (0052). */
  "push.test": z.object({}),
  /** Estado del push del hub: transporte, detalle y conexión. Sin endpoints ni secretos. */
  "push.status": z.object({}),
  /** Carpetas de un directorio del equipo del hub (por defecto, el home), para elegir el entorno. */
  "fs.list": z.object({ path: z.string().optional(), showHidden: z.boolean().optional(), nodeId: z.string().min(1).optional() }),
  /** Repos de tu cuenta de GitHub (vía `gh`). */
  /** Archivos de un proyecto (relativos) que encajan con `query`, para referenciarlos con @. */
  /** Qué tiene el repo para verificarse (harness, linter, tests, feature maps, CI). */
  "fs.health": z.object({ dir: z.string(), nodeId: z.string().min(1).optional() }),
  "fs.files": z.object({ dir: z.string(), query: z.string().default(""), limit: z.number().int().min(1).max(200).default(30), nodeId: z.string().min(1).optional() }),
  "github.repos": z.object({}),
  /** Clona un repo (`dueño/nombre`) dentro de `parentDir`; si ya estaba clonado, lo reutiliza. */
  "github.clone": z.object({ repo: z.string(), parentDir: z.string() }),
  "board.get": z.object({ projectDir: z.string().optional() }),
  /** Solo las archivadas (el tablero no las lista): vista «Archived». */
  "board.archived": z.object({ projectDir: z.string().optional() }),
  "card.create": z.object({
    projectDir: z.string(),
    title: z.string().min(1),
    body: z.string().default(""),
    feature: z.string().optional(),
  }),
  "card.update": z.object({
    cardId: z.string(),
    title: z.string().min(1).optional(),
    body: z.string().optional(),
    feature: z.string().optional(),
  }),
  "card.move": z.object({ cardId: z.string(), to: CardStatus, reason: z.string().optional() }),
  /** Archiva una tarjeta en done, blocked o backlog (a mano): sale del tablero. */
  "card.archive": z.object({ cardId: z.string(), reason: z.string().optional() }),
  /** Desarchiva: vuelve a su estado anterior. */
  "card.unarchive": z.object({ cardId: z.string() }),
  "card.assign": z.object({ cardId: z.string(), ownerSessionId: z.string().optional(), assignees: z.array(z.string()).optional() }),
  "card.comment": z.object({ cardId: z.string(), text: z.string().min(1) }),
  "evidence.attach": z.object({ cardId: z.string(), path: z.string(), kind: EvidenceKind }),
  /** Enlace firmado y con caducidad para ver un adjunto ya subido a una sesión (miniatura y visor del chat). */
  "attachment.link": z.object({ sessionId: z.string(), attachmentId: z.string() }),
  /** Enlace firmado y con caducidad para ver el archivo de una evidencia (GET en el mismo host que el WebSocket). */
  "evidence.link": z.object({ cardId: z.string(), evidenceId: z.string() }),
  /** Pide a una persona que revise una tarjeta en review; el hub registra su veredicto (docs/decisions/0019). */
  "card.review": z.object({ cardId: z.string(), personaId: z.string() }),
  /** Prueba los gates de un proyecto: el harness que se pasa o, sin él, el guardado (0024). No toca tarjetas. */
  /** Vuelve a correr un gate de la tarjeta (el del harness con ese nombre), sin el resto. */
  "card.rerunGate": z.object({ cardId: z.string(), gate: z.string() }),
  /** Arena (0031): 2 o 3 personas hacen la tarjeta a la vez, cada una en su worktree. Juez: el revisor si no se dice. */
  "card.arena.start": z.object({ cardId: z.string(), personaIds: z.array(z.string()).min(2).max(3), judgePersonaId: z.string().optional() }),
  "card.arena.promote": z.object({ cardId: z.string(), attemptId: z.string() }),
  "card.arena.discard": z.object({ cardId: z.string() }),
  "harness.run": z.object({ projectDir: z.string(), harness: Harness.optional() }),
  /** Valida y guarda `.potion/harness.json` en el proyecto. */
  "harness.save": z.object({ projectDir: z.string(), harness: Harness }),
  "verdict.submit": z.object({
    cardId: z.string(),
    verdict: VerdictValue,
    reason: z.string().min(1),
    evidenceIds: z.array(z.string()).default([]),
  }),
  ...DebateMessages,
  /** Datos para emparejar otro dispositivo: URL WebSocket alcanzable y PIN temporal de 6 dígitos. */
  "pairing.info": z.object({}),
  ...TerminalMessages,
  ...CommandMessages,
  ...EvalMessages,
  ...RoutineMessages,
  ...MemoryMessages,
  ...PlanMessages,
  ...QuestionMessages,
  ...BrowserMessages,
  ...SearchMessages,
  ...LooseMessages,
  ...NodeMessages,
  ...ConnectorMessages,
  ...CrewMessages,
  ...DeployMessages,
} as const;

export type ClientMessageType = keyof typeof ClientMessages;
export type ClientPayload<T extends ClientMessageType> = z.infer<(typeof ClientMessages)[T]>;

export const ClientEnvelope = z.object({
  type: z.string(),
  id: z.string().min(1),
  payload: z.unknown().default({}),
});
export type ClientEnvelope = z.infer<typeof ClientEnvelope>;
