import { z } from "zod";

/** Contenido de `roles/<id>.yaml`. */
export const RoleConfig = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, "id en kebab-case"),
  name: z.string(),
  /** Cómo trabaja este rol: se añade al system prompt de la persona. */
  contract: z.string(),
  /** Herramientas del hub (MCP "potion") que puede usar. Por defecto, ninguna. */
  hubTools: z.array(z.string()).default([]),
  /** Herramientas de Claude Code que el rol tiene prohibidas, además de las de la persona. */
  denyTools: z.array(z.string()).default([]),
});
export type Role = z.infer<typeof RoleConfig>;

/** Rol para una persona cuyo `role` no tiene definición: sin contrato extra y sin herramientas del hub. */
export const unknownRole = (id: string): Role => ({ id, name: id, contract: "", hubTools: [], denyTools: [] });
