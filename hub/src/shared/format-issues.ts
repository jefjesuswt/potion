import type { ZodError } from "zod";

/** "campo.sub: mensaje; otro: mensaje": los errores de zod en una línea legible. */
export function formatIssues(error: ZodError): string {
  return error.issues.map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`).join("; ");
}
