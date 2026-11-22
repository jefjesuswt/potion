import { createHmac, timingSafeEqual } from "node:crypto";

export type SignedDecision = { requestId: string; decision: "allow" | "deny" };

/**
 * Firma los botones de las notificaciones. Las notificaciones pasan por el servidor ntfy,
 * así que nunca llevan el token del hub: cada botón lleva una firma HMAC que solo sirve para
 * esa petición y esa decisión. El PermissionBroker ya impide usarla dos veces.
 */
export class ActionSigner {
  constructor(private readonly secret: string) {}

  sign(d: SignedDecision): string {
    return createHmac("sha256", this.secret).update(`${d.requestId}:${d.decision}`).digest("hex");
  }

  verify(d: SignedDecision, signature: string): boolean {
    const expected = Buffer.from(this.sign(d));
    const given = Buffer.from(signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }
}
