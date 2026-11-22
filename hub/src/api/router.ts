import { ClientMessages, type ClientMessageType, type ClientPayload } from "../protocol/index.ts";

export type Handler<T extends ClientMessageType> = (payload: ClientPayload<T>) => unknown | Promise<unknown>;
export type HandlerMap = { [T in ClientMessageType]?: Handler<T> };

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Valida el payload con el esquema del protocolo y despacha al handler registrado para ese tipo. */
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
    if (!parsed.success) throw new ApiError("invalid_payload", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    return handler(parsed.data as never);
  }
}
