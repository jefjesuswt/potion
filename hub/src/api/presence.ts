import type { OriginClient, TurnOrigin } from "../protocol/turn-origin.ts";

/**
 * Qué conexiones tienen la app en primer plano (para el push) y qué plataforma
 * declaró cada una en su `hello` (para la línea de origen del turno, 0051 §2).
 */
export class Presence {
  private readonly conns = new Map<object, { foreground: boolean; client?: OriginClient }>();

  set(connection: object, isForeground: boolean, client?: OriginClient): void {
    this.conns.set(connection, { foreground: isForeground, client: client ?? this.conns.get(connection)?.client });
  }

  remove(connection: object): void {
    this.conns.delete(connection);
  }

  /** Conexiones Android en segundo plano: las únicas que reciben `push.notify` (0052 §1). */
  androidBackground(): object[] {
    const out: object[] = [];
    for (const [conn, c] of this.conns) if (c.client === "android" && !c.foreground) out.push(conn);
    return out;
  }

  /** Todas las conexiones Android (para `push.cancel`: también limpia al estar en primer plano). */
  androidAll(): object[] {
    const out: object[] = [];
    for (const [conn, c] of this.conns) if (c.client === "android") out.push(conn);
    return out;
  }

  hasForegroundClient(): boolean {
    for (const c of this.conns.values()) if (c.foreground) return true;
    return false;
  }

  /** Plataforma declarada en el `hello` de la conexión, si dijo alguna. */
  clientOf(connection: object): OriginClient | undefined {
    return this.conns.get(connection)?.client;
  }

  /**
   * Origen calculado en el borde desde la conexión. Sin `hello.client` (cliente viejo o
   * herramienta interna) no hay: no se inventa «desconocido».
   */
  originOf(connection: object): TurnOrigin | undefined {
    const c = this.conns.get(connection);
    if (!c?.client) return undefined;
    return { client: c.client, foreground: c.foreground };
  }
}
