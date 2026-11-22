import { DomainError } from "../shared/domain-error.ts";
import { formatIssues } from "../shared/format-issues.ts";
import {
  ClientMessages,
  ClientResponses,
  type ClientMessageType,
  type ClientPayload,
  type ClientResponse,
} from "../protocol/index.ts";

/** Las respuestas vacías (null) se pueden devolver como `void`. */
type HandlerResult<T extends ClientMessageType> = ClientResponse<T> extends null ? void | null : ClientResponse<T>;
export type Handler<T extends ClientMessageType> = (payload: ClientPayload<T>) => HandlerResult<T> | Promise<HandlerResult<T>>;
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

  async dispatch(type: string, payload: unknown): Promise<unknown> {
    if (!(type in ClientMessages)) throw new ApiError("unknown_type", `Tipo de mensaje desconocido: ${type}`);
    const t = type as ClientMessageType;
    const handler = this.handlers[t] as Handler<typeof t> | undefined;
    if (!handler) throw new ApiError("unhandled", `Sin handler para ${type}`);
    const parsed = ClientMessages[t].safeParse(payload ?? {});
    if (!parsed.success) throw new ApiError("invalid_payload", formatIssues(parsed.error));
    const result = (await handler(parsed.data as never)) ?? null;
    const checked = ClientResponses[t].safeParse(result);
    if (!checked.success) {
      console.error(`[router] respuesta de ${type} fuera de contrato: ${formatIssues(checked.error)}`);
      throw new ApiError("internal", "El hub generó una respuesta inválida.");
    }
    return checked.data;
  }
}
