import { existsSync, mkdirSync, statSync } from "node:fs";
import type { Persona } from "../personas/persona.ts";
import { SessionError } from "./session-error.ts";

export type StartInputChecks = { resumeId?: string; fork?: boolean; attachments?: string[]; draftId?: string; nodeId?: string; projectDir?: string };

/**
 * Comprueba la entrada de `session.start` antes de crear nada y devuelve la carpeta de la sesión
 * (`chatsDir` si no trae ninguna, creándola si hace falta).
 */
export function checkStartInput(input: StartInputChecks, persona: Persona, chatsDir: string): string {
  if ((input.resumeId || input.fork) && !persona.loose) {
    throw new SessionError("invalid", "resumeId and fork are only supported for loose sessions.");
  }
  if (input.fork && !input.resumeId) throw new SessionError("invalid", "fork requires resumeId.");
  if (input.nodeId && input.attachments?.length) {
    throw new SessionError("invalid", "Attachments aren't available on remote nodes.");
  }
  if (input.attachments?.length && !input.draftId) {
    throw new SessionError("invalid", "Attachments on session.start need their draftId.");
  }
  if (input.draftId && !input.attachments?.length) {
    throw new SessionError("invalid", "draftId needs its attachments.");
  }
  if (!input.projectDir) {
    mkdirSync(chatsDir, { recursive: true });
    return chatsDir;
  }
  if (!existsSync(input.projectDir) || !statSync(input.projectDir).isDirectory()) {
    throw new SessionError("invalid", `Project folder not found: ${input.projectDir}`);
  }
  return input.projectDir;
}
