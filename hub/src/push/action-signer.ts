import { hmacHex, hmacMatches } from "../shared/hmac.ts";

export type SignedDecision = { requestId: string; decision: "allow" | "deny" };

/**
 * Firma los botones de las notificaciones. Las notificaciones pasan por el servidor ntfy,
 * así que nunca llevan el token del hub: cada botón lleva una firma HMAC que solo sirve para
 * esa petición y esa decisión. El PermissionBroker ya impide usarla dos veces.
 */
export class ActionSigner {
  constructor(private readonly secret: string) {}

  sign(d: SignedDecision): string {
    return hmacHex(this.secret, `${d.requestId}:${d.decision}`);
  }

  verify(d: SignedDecision, signature: string): boolean {
    return hmacMatches(this.secret, `${d.requestId}:${d.decision}`, signature);
  }
}
