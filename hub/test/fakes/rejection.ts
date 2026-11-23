/**
 * El error con el que se rechaza [p]; falla si se resuelve. Sustituye a `expect(p).rejects`, que en
 * Bun para Windows (1.3.14) se cuelga cuando el rechazo depende de E/S (WebSocket, fetch): no deja
 * correr el bucle de eventos mientras espera.
 */
export function rejectionOf(p: Promise<unknown>): Promise<unknown> {
  return p.then(
    (value) => {
      throw new Error(`Se esperaba un rechazo y se resolvió con: ${JSON.stringify(value)}`);
    },
    (err: unknown) => err,
  );
}
