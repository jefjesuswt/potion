import { basename } from "node:path";
import type { HttpRoute } from "../api/http-route.ts";
import { DomainError } from "./domain-error.ts";
import { hmacHex, hmacMatches } from "./hmac.ts";

const DEFAULT_TTL_MS = 15 * 60_000;

export type SignedFileLinksDeps = {
  /** Ruta del GET (`/evidence`, `/attachments`). */
  path: string;
  /** Nombres de los dos parámetros que identifican el archivo (`card`/`ev`, `session`/`id`). */
  keys: readonly [string, string];
  /** Ruta absoluta del archivo; lanza `DomainError` si no existe. */
  resolve: (a: string, b: string) => string;
  /** Secreto de las firmas. Si cambia (p. ej. al reiniciar el hub), los enlaces viejos dejan de valer. */
  secret: string;
  ttlMs?: number;
  now?: () => number;
};

/**
 * Enlaces firmados y con caducidad a un archivo del hub. Un `<img>` o un reproductor no pueden
 * mandar el token del hub, así que el enlace lleva una firma que solo vale para ese archivo y
 * hasta esa hora. Lo usan la evidencia de las tarjetas y los adjuntos del chat.
 */
export class SignedFileLinks {
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(private readonly d: SignedFileLinksDeps) {
    this.ttlMs = d.ttlMs ?? DEFAULT_TTL_MS;
    this.now = d.now ?? Date.now;
  }

  /** Ruta relativa al hub (`/evidence?...`); la app le pone delante el host con el que ya habla. */
  link(a: string, b: string): { path: string; expiresAt: number } {
    this.d.resolve(a, b); // falla ya si no existe
    const exp = this.now() + this.ttlMs;
    const [ka, kb] = this.d.keys;
    const q = new URLSearchParams({ [ka]: a, [kb]: b, exp: String(exp), sig: this.sign(a, b, exp) });
    return { path: `${this.d.path}?${q}`, expiresAt: exp };
  }

  /** GET: sirve el archivo si la firma vale y no ha caducado. Bun atiende los `Range` del video. */
  route(): HttpRoute {
    return {
      method: "GET",
      path: this.d.path,
      handle: (req) => {
        const q = new URL(req.url).searchParams;
        const [a, b, exp, sig] = [...this.d.keys, "exp", "sig"].map((k) => q.get(k) ?? "");
        const expiresAt = Number(exp);
        if (!a || !b || !Number.isFinite(expiresAt) || !hmacMatches(this.d.secret, `${a}:${b}:${expiresAt}`, sig)) {
          return new Response("Invalid signature.", { status: 403 });
        }
        if (expiresAt < this.now()) return new Response("Link expired.", { status: 410 });
        try {
          const path = this.d.resolve(a, b);
          // El mismo enlace sirve el mismo archivo hasta que caduca: el navegador no lo vuelve a bajar.
          const maxAge = Math.max(0, Math.floor((expiresAt - this.now()) / 1000));
          return new Response(Bun.file(path), {
            headers: { "Content-Disposition": `inline; filename="${basename(path).replace(/"/g, "")}"`, "Cache-Control": `private, max-age=${maxAge}` },
          });
        } catch (err) {
          if (err instanceof DomainError) return new Response(err.message, { status: 404 });
          throw err;
        }
      },
    };
  }

  private sign(a: string, b: string, exp: number): string {
    return hmacHex(this.d.secret, `${a}:${b}:${exp}`);
  }
}
