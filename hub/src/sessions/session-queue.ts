export type QueuedStart = { sessionId: string; text?: string };

/** Cola FIFO de sesiones que esperan capacidad para arrancar. */
export class SessionQueue {
  private readonly items: QueuedStart[] = [];

  enqueue(item: QueuedStart): number {
    this.items.push(item);
    return this.items.length;
  }

  shift(): QueuedStart | undefined {
    return this.items.shift();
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
