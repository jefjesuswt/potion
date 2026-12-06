import type { AttachmentMeta, TurnOrigin, TurnSource } from "../protocol/index.ts";

export type QueuedAttachment = AttachmentMeta & { path: string };

export type QueuedStart = { sessionId: string; runtime: string; text?: string; resumeId?: string; fork?: boolean; origin?: TurnOrigin; source?: TurnSource; attachments?: QueuedAttachment[] };

/** Cola FIFO de sesiones que esperan capacidad para arrancar (cada runtime puede avanzar sin bloquear a los demás). */
export class SessionQueue {
  private readonly items: QueuedStart[] = [];

  enqueue(item: QueuedStart): number {
    this.items.push(item);
    return this.items.length;
  }

  shift(): QueuedStart | undefined {
    return this.items.shift();
  }

  /** Saca la primera sesión en cola cuyo runtime puede arrancar ahora. */
  shiftMatching(canStart: (runtime: string) => boolean): QueuedStart | undefined {
    const i = this.items.findIndex((q) => canStart(q.runtime));
    if (i < 0) return undefined;
    return this.items.splice(i, 1)[0];
  }

  /** Runtimes distintos con al menos una sesión esperando, en orden FIFO. */
  waitingRuntimes(): string[] {
    return [...new Set(this.items.map((q) => q.runtime))];
  }

  remove(sessionId: string): boolean {
    const i = this.items.findIndex((q) => q.sessionId === sessionId);
    if (i >= 0) this.items.splice(i, 1);
    return i >= 0;
  }

  get size(): number {
    return this.items.length;
  }
}
