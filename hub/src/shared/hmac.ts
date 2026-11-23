import { createHmac, timingSafeEqual } from "node:crypto";

/** Firma HMAC-SHA256 en hex. La usan los botones de las notificaciones y los enlaces a la evidencia. */
export function hmacHex(secret: string, text: string): string {
  return createHmac("sha256", secret).update(text).digest("hex");
}

/** Compara en tiempo constante. */
export function hmacMatches(secret: string, text: string, signature: string): boolean {
  const expected = Buffer.from(hmacHex(secret, text));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
