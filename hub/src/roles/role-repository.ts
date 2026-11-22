import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { formatIssues } from "../shared/format-issues.ts";
import { RoleConfig, unknownRole, type Role } from "./role.ts";

/**
 * Roles desde `<dir>/<id>.yaml`. Se buscan en orden: primero tus overrides (`~/.potion/roles`),
 * luego los que trae el repo (`roles/`). Se lee del disco en cada llamada, como las personas.
 */
export class RoleRepository {
  constructor(
    private readonly dirs: string[],
    private readonly onInvalid: (message: string) => void = (m) => console.warn(`[roles] ${m}`),
  ) {}

  get(id: string): Role {
    if (!/^[a-z0-9-]+$/.test(id)) return unknownRole(id);
    for (const dir of this.dirs) {
      const file = join(dir, `${id}.yaml`);
      if (!existsSync(file)) continue;
      let raw: unknown;
      try {
        raw = Bun.YAML.parse(readFileSync(file, "utf8"));
      } catch (err) {
        this.onInvalid(`${file} no es YAML válido: ${(err as Error).message}`);
        continue;
      }
      const parsed = RoleConfig.safeParse(raw);
      if (parsed.success && parsed.data.id === id) return parsed.data;
      this.onInvalid(`${file} inválido: ${parsed.success ? `declara id "${parsed.data.id}"` : formatIssues(parsed.error)}`);
    }
    return unknownRole(id);
  }
}
