/**
 * Qué conexiones tienen la app en primer plano. Las notificaciones push solo se mandan
 * cuando ninguna lo está: si estás mirando la app, ya ves el evento en vivo.
 */
export class Presence {
  private readonly foreground = new Map<object, boolean>();

  set(connection: object, isForeground: boolean): void {
    this.foreground.set(connection, isForeground);
  }

  remove(connection: object): void {
    this.foreground.delete(connection);
  }

  hasForegroundClient(): boolean {
    for (const fg of this.foreground.values()) if (fg) return true;
    return false;
  }
}
