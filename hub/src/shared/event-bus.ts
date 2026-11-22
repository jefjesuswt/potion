/** Bus de eventos tipado y síncrono. Desacopla a los productores (sesiones, permisos, cuota) de los consumidores (API). */
export class EventBus<Events extends Record<string, unknown>> {
  private readonly handlers = new Map<keyof Events, Set<(payload: never) => void>>();

  on<K extends keyof Events>(type: K, handler: (payload: Events[K]) => void): () => void {
    const set = this.handlers.get(type) ?? new Set();
    set.add(handler as (payload: never) => void);
    this.handlers.set(type, set);
    return () => set.delete(handler as (payload: never) => void);
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    for (const handler of this.handlers.get(type) ?? []) {
      try {
        (handler as (p: Events[K]) => void)(payload);
      } catch (err) {
        console.error(`[event-bus] handler de "${String(type)}" falló`, err);
      }
    }
  }
}
