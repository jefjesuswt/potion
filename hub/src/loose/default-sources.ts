import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { LooseRuntime } from "../protocol/index.ts";
import type { RuntimeRegistry } from "../runtime/runtime-registry.ts";
import type { SessionRepository } from "../store/session-repository.ts";
import { AgyLooseSource } from "./agy-loose-source.ts";
import { ClaudeLooseSource } from "./claude-loose-source.ts";
import type { LooseSource } from "./loose-source.ts";
import { OpencodeLooseSource } from "./opencode-loose-source.ts";

export type DefaultLooseSourcesDeps = {
  runtimes: Pick<RuntimeRegistry, "has">;
  sessions: Pick<SessionRepository, "list">;
  folders: { recent?(): string[] };
  chatsDir: string;
  opencodeExecutable?: string;
};

/** Carpetas recientes de la máquina: las de las sesiones del hub más las exploradas con FolderBrowser, sin repetir. */
export function collectRecentDirs(
  sessions: Pick<SessionRepository, "list">,
  folders: { recent?(): string[] },
  chatsDir: string,
): string[] {
  const chatsRoot = resolve(chatsDir);
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (dir: string) => {
    const clean = dir.trim();
    if (!clean) return;
    const norm = resolve(clean);
    if (norm === chatsRoot || norm.startsWith(`${chatsRoot}/`) || norm.startsWith(`${chatsRoot}\\`)) return;
    if (seen.has(norm) || !existsSync(norm)) return;
    seen.add(norm);
    out.push(norm);
  };
  for (const s of sessions.list()) add(s.projectDir);
  for (const dir of folders.recent?.() ?? []) add(dir);
  return out;
}

/** Crea una fuente de sesiones sueltas por cada runtime instalado en el hub. */
export function createDefaultLooseSources(d: DefaultLooseSourcesDeps): Partial<Record<LooseRuntime, LooseSource>> {
  const sources: Partial<Record<LooseRuntime, LooseSource>> = {};
  if (d.runtimes.has("claude")) sources.claude = new ClaudeLooseSource();
  if (d.runtimes.has("opencode")) {
    sources.opencode = new OpencodeLooseSource({
      executable: d.opencodeExecutable ?? "opencode",
      recentDirs: () => collectRecentDirs(d.sessions, d.folders, d.chatsDir),
    });
  }
  if (d.runtimes.has("agy")) sources.agy = new AgyLooseSource();
  return sources;
}
