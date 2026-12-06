import type { ZodRawShape } from "zod";
import type { CommandContext } from "../api/router.ts";
import type { ClientMessageType } from "../protocol/index.ts";
import type { HubTool, HubToolCall } from "../runtime/agent-runtime.ts";
import type { QuestionBroker } from "../questions/question-broker.ts";
import { clarifyTool } from "../questions/clarify-tool.ts";
import { type HubToolInfo, type ToolGroup } from "./tool-groups.ts";
import type { CrewTracker } from "../crew/crew-tracker.ts";
import { crewTools } from "../crew/crew-tools.ts";
import type { SessionQueries } from "../sessions/session-queries.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { SearxngClient } from "../search/searxng-client.ts";
import type { WorktreeManager } from "../workspace/worktree-manager.ts";
import { boardTools } from "./tools/board-tools.ts";
import { memoryTools } from "./tools/memory-tools.ts";
import { permissionTools } from "./tools/permission-tools.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import { routineTools } from "./tools/routine-tools.ts";
import { searchTools } from "./tools/search-tools.ts";
import { sessionTools } from "./tools/session-tools.ts";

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
  /** Plan y subagentes (`progress`, `step`): sin él, esas herramientas no existen. */
  crew?: CrewTracker;
  /** La tarjeta de confirmación de `persona_permissions`. */
  permissions?: Pick<PermissionBroker, "request">;
  newId?: () => string;
};

export type ToolDef = {
  name: string;
  description: string;
  /** Grupo y pista del mapa de capacidades (0051 §1): obligatorios para que el mapa no se quede atrás. */
  group: ToolGroup;
  hint: string;
  input: ZodRawShape;
  run(args: Record<string, unknown>, host: ToolHost, ctx: CommandContext, call?: HubToolCall): Promise<unknown>;
};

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

  forSession(host: ToolHost, allowed: string[]): (HubTool & HubToolInfo)[] {
    const ctx: CommandContext = { actor: { kind: "session", sessionId: host.sessionId, personaId: host.personaId } };
    return this.defs
      .filter((t) => allowed.includes(t.name))
      .map((t) => ({
        name: t.name,
        description: t.description,
        group: t.group,
        hint: t.hint,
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

  /** Catálogo entero, para el test que impide que el mapa se desincronice (0051 §1, estado 3). */
  get definitions(): readonly ToolDef[] {
    return this.defs;
  }

  private catalog(): ToolDef[] {
    const newId = this.d.newId ?? (() => crypto.randomUUID());
    return [
      clarifyTool(this.d.questions),
      ...(this.d.crew ? crewTools(this.d.crew) : []),
      ...sessionTools({ dispatch: this.d.dispatch, queries: this.d.queries, worktrees: this.d.worktrees, newId }),
      ...boardTools(this.d.dispatch),
      ...memoryTools(this.d.dispatch),
      ...(this.d.permissions ? permissionTools(this.d.dispatch, this.d.permissions, newId) : []),
      ...routineTools(this.d.dispatch),
      ...searchTools(this.d.search),
    ];
  }
}
