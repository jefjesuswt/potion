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

/** Con `POTION_LOOSE=off` no se crea ninguna fuente: el hub de prueba del web e2e no lee el HOME real (`~/.claude`, `~/.gemini`, CLIs de opencode). Sin aislar, el visual-pass e2e llevó el hub a 2,6 GB de RSS en <1 s (4,2 GB en otra corrida) y tumbó el hub real por OOM con varios e2e a la vez (tarjeta 513ae43a). */
export function looseSourcesDisabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.POTION_LOOSE === "off";
}

/** Crea una fuente de sesiones sueltas por cada runtime instalado en el hub. */
export function createDefaultLooseSources(d: DefaultLooseSourcesDeps): Partial<Record<LooseRuntime, LooseSource>> {
  if (looseSourcesDisabled()) return {};
  const sources: Partial<Record<LooseRuntime, LooseSource>> = {};
  if (d.runtimes.has("claude")) sources.claude = new ClaudeLooseSource();
  if (d.runtimes.has("agy")) sources.agy = new AgyLooseSource();
  if (d.runtimes.has("opencode")) {
    const others = [sources.claude, sources.agy].filter((s): s is LooseSource => !!s);
    sources.opencode = new OpencodeLooseSource({
      executable: d.opencodeExecutable ?? "opencode",
      recentDirs: () => opencodeCandidateDirs(collectRecentDirs(d.sessions, d.folders, d.chatsDir), others),
    });
  }
  return sources;
}

/** Máximo de carpetas en las que se pregunta a opencode (una llamada a la CLI por carpeta). */
export const OPENCODE_MAX_DIRS = 30;

/**
 * Dónde buscar sesiones de opencode: las carpetas recientes del hub y las de las sesiones de los otros runtimes
 * (Claude Code y agy saben listar toda la máquina; opencode no). Las más recientes primero, hasta OPENCODE_MAX_DIRS.
 */
export async function opencodeCandidateDirs(hubDirs: string[], others: Pick<LooseSource, "list">[]): Promise<string[]> {
  const fromOthers = (await Promise.all(others.map((s) => s.list().catch(() => [])))).flat().sort((a, b) => b.updatedAt - a.updatedAt);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const dir of [...hubDirs, ...fromOthers.map((s) => s.projectDir)]) {
    if (!dir || seen.has(dir) || !existsSync(dir)) continue;
    seen.add(dir);
    out.push(dir);
    if (out.length >= OPENCODE_MAX_DIRS) break;
  }
  return out;
}
