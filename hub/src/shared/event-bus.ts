/**
 * Bus de eventos tipado. Desacopla a los productores (sesiones, permisos, cuota, tablero) de los consumidores.
 * Por defecto entrega de forma síncrona. Los consumidores con efectos (push, avisos al coordinador) se
 * suscriben con `{ deferred: true }`: reciben el evento cuando termina la transición en curso, sin reentrar en ella.
 */
export class EventBus<Events extends Record<string, unknown>> {
  private readonly handlers = new Map<keyof Events, Set<(payload: never) => void>>();

  on<K extends keyof Events>(type: K, handler: (payload: Events[K]) => void, opts: { deferred?: boolean } = {}): () => void {
    const run = opts.deferred ? (p: Events[K]) => queueMicrotask(() => this.safely(type, handler, p)) : handler;
    const set = this.handlers.get(type) ?? new Set();
    set.add(run as (payload: never) => void);
    this.handlers.set(type, set);
    return () => set.delete(run as (payload: never) => void);
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    for (const handler of this.handlers.get(type) ?? []) this.safely(type, handler as (p: Events[K]) => void, payload);
  }

  private safely<K extends keyof Events>(type: K, handler: (p: Events[K]) => void, payload: Events[K]): void {
    try {
      handler(payload);
    } catch (err) {
      console.error(`[event-bus] handler de "${String(type)}" falló`, err);
    }
  }
}
