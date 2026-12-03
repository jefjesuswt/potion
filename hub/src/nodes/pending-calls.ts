type PendingCall = {
  owner: string;
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

/**
 * Tabla de correlación de llamadas en vuelo: da un id a cada una, la falla si vence su plazo y la resuelve
 * cuando llega la respuesta con ese id, solo si viene de quien la recibió (`owner`, p. ej. el nodo).
 */
export class PendingCalls {
  private readonly pending = new Map<string, PendingCall>();
  private nextId = 1;

  constructor(private readonly prefix = "nc-") {}

  /** Abre una llamada para [owner]. Pasado [timeoutMs], falla con el error de [onTimeout]. */
  open(owner: string, timeoutMs: number, onTimeout: () => Error): { id: string; result: Promise<unknown> } {
    const id = `${this.prefix}${this.nextId++}`;
    const result = new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(onTimeout());
      }, timeoutMs);
      this.pending.set(id, { owner, resolve, reject, timer });
    });
    return { id, result };
  }

  /** Respuesta para [id]. false si no hay tal llamada o es de otro [owner]. */
  resolve(id: string, value: unknown, owner?: string): boolean {
    const p = this.take(id, owner);
    p?.resolve(value);
    return Boolean(p);
  }

  /** Falla la llamada [id]. false si no hay tal llamada o es de otro [owner]. */
  reject(id: string, err: Error, owner?: string): boolean {
    const p = this.take(id, owner);
    p?.reject(err);
    return Boolean(p);
  }

  /** Falla todas las llamadas en vuelo de [owner] (p. ej. el nodo se desconectó). */
  rejectAll(owner: string, err: Error): void {
    for (const [id, p] of [...this.pending.entries()]) if (p.owner === owner) this.reject(id, err);
  }

  get size(): number {
    return this.pending.size;
  }

  private take(id: string, owner?: string): PendingCall | undefined {
    const p = this.pending.get(id);
    if (!p || (owner !== undefined && p.owner !== owner)) return undefined;
    clearTimeout(p.timer);
    this.pending.delete(id);
    return p;
  }
}
