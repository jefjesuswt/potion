import type { LooseSessionService } from "../loose/loose-session-service.ts";
import type { HandlerMap } from "./router.ts";

/** Handlers de sesiones sueltas: listar, leer historial y continuar sin persona (docs/decisions/0046). */
export const looseHandlers = (loose: LooseSessionService): HandlerMap => ({
  "loose.runtimes": () => loose.runtimes(),
  "loose.list": (p) => loose.list(p),
  "loose.history": (p) => loose.history(p),
  "loose.continue": (p, { actor }) => loose.continue(p, actor),
});
