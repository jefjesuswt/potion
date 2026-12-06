import { z } from "zod";

/**
 * Todos los códigos de error que el hub puede devolver. La app los usa para decidir qué mostrar,
 * así que son parte del contrato: añadir uno es un cambio de protocolo.
 */
export const ErrorCode = z.enum([
  // Transporte y sobre
  "unauthorized",
  "already_authenticated",
  "bad_json",
  "bad_envelope",
  "unknown_type",
  "unhandled",
  "invalid_payload",
  "internal",
  // Dominio
  "not_found",
  "invalid",
  "invalid_path",
  "invalid_persona",
  "invalid_config",
  "capacity",
  "not_live",
  "not_pending",
  "forbidden",
  "memory_full",
  /** Una herramienta externa no está disponible o falló (p. ej. `gh` sin sesión). */
  "unavailable",
  // Nodos (0046)
  "node_offline",
  "node_timeout",
  // Guardrails del tablero
  "transition",
  "needs_pass",
  "needs_human",
  "needs_reason",
  "needs_gates",
  /** Archivar exige done; mover exige no estar archivada. */
  "not_done",
  "archived",
]);
export type ErrorCode = z.infer<typeof ErrorCode>;
