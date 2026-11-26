import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Dónde deja el hub una copia legible de cada versión, relativa al proyecto. */
export const PLANS_DIR = ".potion/plans";

/** Puerto para escribir la copia en disco (en tests, un doble en memoria). */
export interface PlanFiles {
  /** Devuelve la ruta relativa escrita, o null si no se pudo (no bloquea la revisión). */
  write(projectDir: string, sessionId: string, version: number, text: string): string | null;
}

/** `<proyecto>/.potion/plans/<sesión>-vN.md`. */
export class DiskPlanFiles implements PlanFiles {
  write(projectDir: string, sessionId: string, version: number, text: string): string | null {
    const rel = `${PLANS_DIR}/${sessionId}-v${version}.md`;
    try {
      mkdirSync(join(projectDir, PLANS_DIR), { recursive: true });
      writeFileSync(join(projectDir, rel), text.endsWith("\n") ? text : `${text}\n`);
      return rel;
    } catch (err) {
      console.warn(`[plans] no se pudo escribir ${rel}: ${err instanceof Error ? err.message : err}`);
      return null;
    }
  }
}
