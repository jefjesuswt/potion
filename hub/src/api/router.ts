import { DomainError } from "../shared/domain-error.ts";
import { formatIssues } from "../shared/format-issues.ts";
import {
  type Actor,
  ClientMessages,
  ClientResponses,
  type ClientMessageType,
  type ClientPayload,
  type ClientResponse,
  type TurnOrigin,
} from "../protocol/index.ts";

/** Quién manda el comando. Sale de la conexión (app = humano; MCP = la sesión dueña), nunca del payload. */
export type CommandContext = { actor: Actor; /** Origen calculado en el borde; ausente sin `hello.client`. */ origin?: TurnOrigin };
export const HUMAN_CONTEXT: CommandContext = Object.freeze({ actor: Object.freeze({ kind: "human" as const }) });

/** Las respuestas vacías (null) se pueden devolver como `void`. */
type HandlerResult<T extends ClientMessageType> = ClientResponse<T> extends null ? void | null : ClientResponse<T>;
export type Handler<T extends ClientMessageType> = (
  payload: ClientPayload<T>,
  ctx: CommandContext,
) => HandlerResult<T> | Promise<HandlerResult<T>>;
export type HandlerMap = { [T in ClientMessageType]?: Handler<T> };

export class ApiError extends DomainError {}

/**
 * Valida el payload con el esquema del protocolo, despacha al handler de ese tipo y valida también
 * la respuesta: lo que sale hacia la app cumple siempre ClientResponses (y no lleva campos de más).
 */
export class Router {
  private readonly handlers: HandlerMap = {};

  register(map: HandlerMap): this {
    Object.assign(this.handlers, map);
    return this;
  }

  async dispatch(type: string, payload: unknown, ctx: CommandContext): Promise<unknown> {
    if (!(type in ClientMessages)) throw new ApiError("unknown_type", `Unknown message type: ${type}`);
    const t = type as ClientMessageType;
    const handler = this.handlers[t] as Handler<typeof t> | undefined;
    if (!handler) throw new ApiError("unhandled", `No handler for ${type}`);
    const parsed = ClientMessages[t].safeParse(payload ?? {});
    if (!parsed.success) throw new ApiError("invalid_payload", formatIssues(parsed.error));
    const result = (await handler(parsed.data as never, ctx)) ?? null;
    const checked = ClientResponses[t].safeParse(result);
    if (!checked.success) {
      console.error(`[router] respuesta de ${type} fuera de contrato: ${formatIssues(checked.error)}`);
      throw new ApiError("internal", "The hub produced an invalid response.");
    }
    return checked.data;
  }
}
