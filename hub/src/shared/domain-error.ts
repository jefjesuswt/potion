/**
 * Error esperado, con un código estable que la app puede interpretar (p. ej. "capacity",
 * "needs_pass"). La API lo devuelve tal cual; cualquier otro error se informa como "internal".
 */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}
