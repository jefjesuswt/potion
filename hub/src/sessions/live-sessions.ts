import type { SessionRecord } from "../store/session-repository.ts";
import type { LiveSession } from "./live-session.ts";

/** De dónde se leen las sesiones guardadas (estado, nodo, última actividad). */
export type SessionLookup = { get(id: string): SessionRecord | null };

/** Las sesiones con proceso vivo, por id: cuántas hay de cada runtime y cuál lleva más tiempo en reposo. */
export class LiveSessions {
  private readonly live = new Map<string, LiveSession>();

  constructor(private readonly records: SessionLookup) {}

  get(sessionId: string): LiveSession | undefined {
    return this.live.get(sessionId);
  }

  set(sessionId: string, session: LiveSession): void {
    this.live.set(sessionId, session);
  }

  delete(sessionId: string): boolean {
    return this.live.delete(sessionId);
  }

  has(sessionId: string): boolean {
    return this.live.has(sessionId);
  }

  get size(): number {
    return this.live.size;
  }

  ids(): string[] {
    return [...this.live.keys()];
  }

  /** Sesiones vivas del runtime indicado: cada runtime compite solo contra su propio límite. */
  countFor(runtime: string): number {
    let n = 0;
    for (const s of this.live.values()) if (s.runtime === runtime) n++;
    return n;
  }

  /** La sesión local en reposo (idle) que lleva más tiempo quieta, de ese runtime o de cualquiera si es undefined. */
  oldestIdle(runtime?: string): SessionRecord | undefined {
    let oldest: SessionRecord | undefined;
    for (const [id, session] of this.live) {
      if (runtime !== undefined && session.runtime !== runtime) continue;
      const record = this.records.get(id);
      if (record && !record.nodeId && record.state === "idle" && (!oldest || record.updatedAt < oldest.updatedAt)) oldest = record;
    }
    return oldest;
  }
}
