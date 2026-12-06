/** Lo que hay que cerrar al apagar el hub. */
export type HubParts = {
  archiveSweep?: { stop(): void };
  nodeLink?: { stop(): void };
  nodeChannel?: { close(): void };
  routines: { stop(): void };
  sessions: { stopAll(): void };
  terminals: { closeAll(): void };
  browsers: { closeAll(): void };
  server: { stop(closeActiveConnections?: boolean): Promise<void> };
  db: { close(): void };
};

const STOP_TIMEOUT_MS = 1_000;
const SHUTDOWN_DELAY_MS = 20;

/**
 * Apagado ordenado: primero lo que trae trabajo nuevo (nodos, rutinas), luego las sesiones y procesos,
 * después el servidor y por último la base.
 */
export async function closeHub(p: HubParts): Promise<void> {
  p.archiveSweep?.stop();
  p.nodeLink?.stop();
  p.nodeChannel?.close();
  p.routines.stop();
  p.sessions.stopAll();
  p.terminals.closeAll();
  p.browsers.closeAll();
  // ponytail: tope de espera. En Bun 1.3.14 para Windows, stop() no resuelve nunca si el servidor
  // cerró antes una conexión (4001/4003), aunque el puerto queda libre al momento. Quitar si Bun lo arregla.
  await Promise.race([p.server.stop(true), Bun.sleep(STOP_TIMEOUT_MS)]);
  p.db.close();
}

/**
 * `hub.shutdown`: la primera petición programa el apagado un momento después (deja salir el ack antes de
 * cerrar el servidor WebSocket); las siguientes no hacen nada.
 */
export function shutdownTrigger(shutdown: () => unknown): () => void {
  let requested = false;
  return () => {
    if (requested) return;
    requested = true;
    setTimeout(() => void shutdown(), SHUTDOWN_DELAY_MS);
  };
}
