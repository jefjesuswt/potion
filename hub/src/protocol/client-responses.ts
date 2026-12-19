import { z } from "zod";
import { Card } from "./board.ts";
import { Harness, HarnessRunResult, RepoHealth } from "./harness.ts";
import { DebateResponses } from "./debate.ts";
import { ModelOption, RuntimeUsage, SlashCommand } from "./session-settings.ts";
import type { ClientMessageType } from "./client-messages.ts";
import { PersonaProfile, UserProfile } from "./persona-config.ts";
import { BackgroundCommand, CommandOutput, TerminalInfo } from "./terminal.ts";
import { BrowserResponses } from "./browser.ts";
import { SearchResponses } from "./search.ts";
import { LooseResponses } from "./loose.ts";
import { NodeResponses } from "./nodes.ts";
import { ConnectorResponses } from "./connectors.ts";
import { CrewResponses } from "./crew.ts";
import { DeployResponses } from "./deploy.ts";
import { EvalResult } from "./eval.ts";
import { Routine, RoutineRun } from "./routine.ts";
import { MemoryProposal } from "./memory.ts";
import { PlanResponses } from "./plan.ts";
import { QuestionSet } from "./questions.ts";
import { PushStatus } from "./push.ts";
import { FolderListing, GithubRepo, HubMessages, MemoryNote, WorkspaceChanges, PermissionRequest, PersonaSummary, SessionSummary } from "./hub-messages.ts";

/** Respuesta sin contenido: `ack.result` es null. */
const Empty = z.null();

/** Un evento del historial: igual que `session.event`, pero siempre con `seq` (es persistente). */
export const StoredSessionEvent = HubMessages["session.event"].extend({ seq: z.number() });

/**
 * Qué devuelve `ack.result` para cada mensaje del cliente. Es la otra mitad del contrato:
 * el Router valida cada respuesta contra esto, y la app Kotlin genera sus tipos a partir de aquí.
 */
export const ClientResponses = {
  hello: Empty,
  "client.presence": Empty,
  "personas.list": z.array(PersonaSummary),
  "sessions.list": z.array(SessionSummary),
  "session.start": SessionSummary,
  "session.configure": SessionSummary,
  /** Comandos que esa sesión puede ejecutar ahora (los de un Claude vivo salen del SDK, no del disco). */
  "session.commands": z.array(SlashCommand),
  "models.list": z.array(ModelOption),
  /** null: el runtime no existe o no sabe dar su uso. */
  "runtime.usage": RuntimeUsage.nullable(),
  "runtime.commands": z.array(SlashCommand),
  "session.send": Empty,
  "session.interrupt": Empty,
  "session.stop": Empty,
  "session.history": z.array(StoredSessionEvent),
  "session.changes": WorkspaceChanges,
  "session.diff": z.object({ path: z.string(), diff: z.string() }),
  "persona.memory": z.array(MemoryNote),
  "persona.get": PersonaProfile,
  "persona.save": PersonaSummary,
  "user.get": UserProfile,
  "user.save": Empty,
  "permissions.list": z.array(PermissionRequest),
  "permission.respond": Empty,
  "push.test": Empty,
  "push.status": PushStatus,
  "fs.list": FolderListing,
  "fs.health": RepoHealth,
  "fs.files": z.object({ files: z.array(z.string()) }),
  "github.repos": z.array(GithubRepo),
  "github.clone": z.object({ path: z.string() }),
  "board.get": z.array(Card),
  "board.archived": z.array(Card),
  "card.create": Card,
  "card.update": Card,
  "card.move": Card,
  "card.archive": Card,
  "card.unarchive": Card,
  "card.assign": Card,
  "card.comment": Card,
  "evidence.attach": Card,
  /** `path` es relativa al hub (`/attachments?...`); `expiresAt` en ms. */
  "attachment.link": z.object({ path: z.string(), expiresAt: z.number() }),
  /** `path` es relativa al hub (`/evidence?...`); `expiresAt` en ms. */
  "evidence.link": z.object({ path: z.string(), expiresAt: z.number() }),
  "verdict.submit": Card,
  "card.review": SessionSummary,
  "card.rerunGate": Card,
  "card.arena.start": Card,
  "card.arena.promote": Card,
  "card.arena.discard": Card,
  "harness.run": HarnessRunResult,
  "harness.save": Harness,
  ...DebateResponses,
  "pairing.info": z.object({ wsUrl: z.string(), pin: z.string(), expiresAt: z.number() }),
  "terminal.open": TerminalInfo,
  "terminal.input": Empty,
  "terminal.resize": Empty,
  "terminal.close": Empty,
  "commands.list": z.array(BackgroundCommand),
  /** null: la sesión ya no está viva y no se puede leer. */
  "command.output": CommandOutput.nullable(),
  "command.stop": BackgroundCommand,
  "evals.run": EvalResult,
  "evals.list": z.array(EvalResult),
  "routines.list": z.array(Routine),
  "routine.save": Routine,
  "routine.delete": Empty,
  "routine.run": RoutineRun,
  "routine.runs": z.array(RoutineRun),
  "memory.proposals.list": z.array(MemoryProposal),
  "memory.proposal.resolve": MemoryProposal,
  "memory.reflect": z.array(MemoryProposal),
  ...PlanResponses,
  "questions.list": z.array(QuestionSet),
  "questions.answer": QuestionSet,
  ...BrowserResponses,
  ...SearchResponses,
  ...LooseResponses,
  ...NodeResponses,
  ...ConnectorResponses,
  ...CrewResponses,
  ...DeployResponses,
} as const satisfies Record<ClientMessageType, z.ZodType>;

export type ClientResponse<T extends ClientMessageType> = z.infer<(typeof ClientResponses)[T]>;
