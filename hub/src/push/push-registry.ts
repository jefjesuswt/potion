import { randomUUID } from "node:crypto";
import type { PushRegistration } from "../protocol/push.ts";

export type StoredRegistration = PushRegistration & { registrationId: string; createdAt: number };

/**
 * Registro de transportes futuros (opciones b/c/d de la 0052). La opción (a)
 * aceptada no lo usa: el WebSocket vivo no necesita registro. Se define en la
 * 0.39.0 para no subir la versión dos veces si se reabre la decisión.
 */
export class PushRegistry {
  private readonly regs = new Map<string, StoredRegistration>();

  register(reg: PushRegistration): StoredRegistration {
    const stored: StoredRegistration = { ...reg, registrationId: randomUUID(), createdAt: Date.now() };
    this.regs.set(stored.registrationId, stored);
    return stored;
  }

  unregister(registrationId: string): boolean {
    return this.regs.delete(registrationId);
  }

  count(): number {
    return this.regs.size;
  }
}
