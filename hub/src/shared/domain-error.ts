import type { ErrorCode } from "../protocol/error-codes.ts";

/**
 * Error esperado, con un código estable que la app puede interpretar (p. ej. "capacity",
 * "needs_pass"). La API lo devuelve tal cual; cualquier otro error se informa como "internal".
 */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}
