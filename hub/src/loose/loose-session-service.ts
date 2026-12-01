import { LOOSE_RUNTIME_NAMES, loosePersonaId } from "../personas/loose-personas.ts";
import type { Actor, LooseContinueMode, LooseHistory, LooseRuntime, LooseRuntimeInfo, LooseSession, SessionSummary } from "../protocol/index.ts";
import { basename } from "node:path";
import { AUX_DIR_PREFIX } from "../runtime/cheap-model.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { LooseSource } from "./loose-source.ts";

export type LooseSessionStarter = {
  start(
    input: { personaId: string; projectDir?: string; title?: string; text?: string; resumeId?: string; fork?: boolean },
    actor?: Actor,
  ): SessionSummary;
};

export type LooseSessionServiceDeps = {
  sources: Partial<Record<LooseRuntime, LooseSource>>;
  sessions: LooseSessionStarter;
};

const HUMAN: Actor = { kind: "human" };

/**
 * Casos de uso de sesiones sueltas: listar conversaciones de los runtimes instalados,
 * leer su historial en solo lectura y continuarlas en Potion (en copia o en el sitio).
 */
export class LooseSessionService {
  constructor(private readonly d: LooseSessionServiceDeps) {}

  async runtimes(): Promise<LooseRuntimeInfo[]> {
    const entries = Object.entries(this.d.sources) as [LooseRuntime, LooseSource | undefined][];
    return Promise.all(
      entries.filter((e): e is [LooseRuntime, LooseSource] => !!e[1]).map(async ([runtime, source]) => ({
        runtime,
        name: LOOSE_RUNTIME_NAMES[runtime],
        canFork: source.canFork,
        searched: await source.searched().catch(() => []),
      })),
    );
  }

  async list(input: { runtime?: LooseRuntime; limit?: number } = {}): Promise<LooseSession[]> {
    const selected = input.runtime ? [this.d.sources[input.runtime]].filter(isDefined) : Object.values(this.d.sources).filter(isDefined);
    if (!selected.length) return [];
    const perSource = await Promise.all(selected.map((s) => s.list({ limit: input.limit }).catch(() => [])));
    const merged = perSource.flat().filter((s) => !isAuxSession(s)).sort((a, b) => b.updatedAt - a.updatedAt);
    return input.limit !== undefined ? merged.slice(0, input.limit) : merged;
  }

  async history(input: { runtime: LooseRuntime; id: string; limit?: number; offset?: number }): Promise<LooseHistory> {
    const source = this.requireSource(input.runtime);
    const result = await source.history(input.id, { limit: input.limit, offset: input.offset });
    if (!result) throw new DomainError("not_found", `Session "${input.id}" not found in ${LOOSE_RUNTIME_NAMES[input.runtime]}.`);
    return result;
  }

  async continue(
    input: { runtime: LooseRuntime; id: string; mode: LooseContinueMode; text?: string },
    actor: Actor = HUMAN,
  ): Promise<SessionSummary> {
    if (input.mode === "fork" && input.runtime === "agy") {
      throw new DomainError("invalid", "Antigravity can't copy a conversation: use mode here.");
    }
    const source = this.requireSource(input.runtime);
    if (input.mode === "fork" && !source.canFork) {
      throw new DomainError("invalid", `${LOOSE_RUNTIME_NAMES[input.runtime]} can't copy a conversation: use mode here.`);
    }
    const loose = await this.findSession(source, input.id);
    if (!loose) throw new DomainError("not_found", `Session "${input.id}" not found in ${LOOSE_RUNTIME_NAMES[input.runtime]}.`);
    const title = input.mode === "fork" ? `Copy of ${loose.title}` : loose.title;
    return this.d.sessions.start(
      {
        personaId: loosePersonaId(input.runtime),
        projectDir: loose.projectDir || undefined,
        title,
        text: input.text,
        resumeId: loose.id,
        fork: input.mode === "fork",
      },
      actor,
    );
  }

  private requireSource(runtime: LooseRuntime): LooseSource {
    const source = this.d.sources[runtime];
    if (!source) throw new DomainError("unavailable", `${LOOSE_RUNTIME_NAMES[runtime]} is not installed on this hub.`);
    return source;
  }

  private async findSession(source: LooseSource, id: string): Promise<LooseSession | null> {
    if (source.get) return source.get(id);
    return (await source.list()).find((s) => s.id === id) ?? null;
  }
}

/** Los turnos auxiliares de Potion (títulos y resúmenes) corren en carpetas `potion-aux-*`: no se listan. */
function isAuxSession(s: LooseSession): boolean {
  return basename(s.projectDir).startsWith(AUX_DIR_PREFIX);
}

function isDefined<T>(v: T | undefined): v is T {
  return v !== undefined;
}
