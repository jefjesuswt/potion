import { randomInt } from "node:crypto";
import type { HttpRoute } from "../api/http-route.ts";

const PIN_TTL_MS = 5 * 60_000;
const MAX_FAILURES = 5;
const LOCKOUT_MS = 5 * 60_000;

export type PairingPin = { pin: string; expiresAt: number };

/**
 * PIN temporal de 6 dígitos para emparejar otro dispositivo sin copiar el token largo.
 * Un solo uso, caduca a los 5 minutos y se bloquea tras 5 intentos fallidos seguidos.
 */
export class PairingPinStore {
  private readonly active = new Map<string, number>();
  private failures = 0;
  private lockedUntil = 0;

  constructor(
    private readonly hubToken = "",
    private readonly now: () => number = () => Date.now(),
  ) {}

  create(ttlMs: number = PIN_TTL_MS): PairingPin {
    this.prune();
    const pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const expiresAt = this.now() + ttlMs;
    this.active.set(pin, expiresAt);
    return { pin, expiresAt };
  }

  /** Valida y consume el PIN; solo ejecuta `produce` si el PIN es válido y no hay bloqueo. */
  redeem<T>(pin: string, produce: () => T): { ok: true; value: T } | { ok: false; locked: boolean } {
    const t = this.now();
    if (t < this.lockedUntil) return { ok: false, locked: true };
    this.prune();
    const clean = pin.replace(/\s+/g, "");
    const exp = this.active.get(clean);
    if (exp === undefined || exp <= t) {
      this.failures += 1;
      if (this.failures >= MAX_FAILURES) {
        this.lockedUntil = t + LOCKOUT_MS;
        this.failures = 0;
        return { ok: false, locked: true };
      }
      return { ok: false, locked: false };
    }
    this.active.delete(clean);
    this.failures = 0;
    return { ok: true, value: produce() };
  }

  exchange(pin: string): { ok: true; token: string } | { ok: false; locked: boolean } {
    const res = this.redeem(pin, () => this.hubToken);
    return res.ok ? { ok: true, token: res.value } : res;
  }

  private prune(): void {
    const t = this.now();
    for (const [k, exp] of this.active) {
      if (exp <= t) this.active.delete(k);
    }
  }
}

/** Ruta HTTP sin autenticación previa: intercambia un PIN temporal por el token del hub. */
export function pairRoute(pins: PairingPinStore): HttpRoute {
  return {
    method: "POST",
    path: "/pair",
    async handle(req) {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return Response.json({ error: "Invalid JSON body." }, { status: 400 });
      }
      const pin = typeof (body as { pin?: unknown })?.pin === "string" ? (body as { pin: string }).pin : "";
      if (!pin.trim()) return Response.json({ error: "PIN required." }, { status: 400 });
      const res = pins.exchange(pin);
      if (res.ok) return Response.json({ token: res.token });
      return Response.json(
        { error: res.locked ? "Too many attempts. Generate a new PIN." : "Invalid or expired PIN." },
        { status: res.locked ? 429 : 401 },
      );
    },
  };
}
