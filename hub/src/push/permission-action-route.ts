import { z } from "zod";
import type { HttpRoute } from "../api/http-route.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { ActionSigner } from "./action-signer.ts";

export const PERMISSION_ACTION_PATH = "/push/permission";

const Body = z.object({ requestId: z.string(), decision: z.enum(["allow", "deny"]), sig: z.string() });

/** POST /push/permission: lo llama el botón Aprobar/Denegar de la notificación. */
export function permissionActionRoute(broker: PermissionBroker, signer: ActionSigner): HttpRoute {
  return {
    method: "POST",
    path: PERMISSION_ACTION_PATH,
    async handle(req) {
      const parsed = Body.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return text(400, "Invalid request.");
      const { requestId, decision, sig } = parsed.data;
      if (!signer.verify({ requestId, decision }, sig)) return text(403, "Invalid signature.");
      const message = decision === "deny" ? "Denegado desde la notificación." : undefined;
      return broker.respond({ requestId, decision, message }) ? text(200, "ok") : text(409, "That request is no longer pending.");
    },
  };
}

const text = (status: number, body: string) => new Response(body, { status });
