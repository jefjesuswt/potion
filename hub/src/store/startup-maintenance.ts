import { FALLBACK_MODELS } from "../models/model-catalog.ts";
import type { Persona } from "../personas/persona.ts";
import { settingsFor } from "../sessions/launch-spec.ts";
import type { PermissionRepository } from "./permission-repository.ts";
import type { SessionRepository } from "./session-repository.ts";
import { environmentOf } from "../workspace/environment.ts";

export type StartupMaintenanceDeps = {
  sessions: SessionRepository;
  permissions: PermissionRepository;
  personas: { get(id: string): Persona | null };
  now: number;
  /** Carpetas del hub: la de los chats sin carpeta y la de los worktrees. */
  dirs: { chats: string; worktrees: string };
};

/** Arreglos de la base al arrancar el hub, antes de que nada lea las sesiones. */
export function runStartupMaintenance({ sessions, permissions, personas, now, dirs }: StartupMaintenanceDeps): void {
  // Al arrancar no hay procesos vivos: lo que quedó abierto se cierra.
  sessions.markOrphansStopped(now);
  permissions.expireAllPending(now);
  // Sesiones de antes de que existieran los ajustes o el runtime por sesión: heredan los de su persona.
  sessions.backfillSettings((personaId) => {
    const p = personas.get(personaId);
    return p ? settingsFor(p) : { model: FALLBACK_MODELS[1]!.value, effort: null, permissionMode: "default" };
  });
  sessions.backfillRuntime((personaId) => personas.get(personaId)?.runtime ?? "claude");
  sessions.backfillEnvironment((dir) => environmentOf(dir, dirs.chats), (dir) => dir.startsWith(`${dirs.worktrees}/`));
}
