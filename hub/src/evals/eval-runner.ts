import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Persona } from "../personas/persona.ts";
import type { PersonaRepository } from "../personas/persona-repository.ts";
import { composePersonaPrompt } from "../personas/prompt-composer.ts";
import {
  EvalResult as EvalResultSchema,
  type EvalRequest,
  type EvalResult,
  type SoulVariant,
  type VariantScore,
} from "../protocol/index.ts";
import type { RoleRepository } from "../roles/role-repository.ts";
import type { RuntimeRegistry } from "../runtime/runtime-registry.ts";
import { runOnce, type OnceResult } from "../runtime/run-once.ts";
import { settingsFor } from "../sessions/session-service.ts";
import { DomainError } from "../shared/domain-error.ts";
import { blindJudge } from "./blind-judge.ts";

export { parseJudgement } from "./blind-judge.ts";
export type { EvalRequest, EvalResult, SoulVariant, VariantScore };

export type EvalRunnerDeps = {
  personas: PersonaRepository;
  roles: RoleRepository;
  runtimes: RuntimeRegistry;
  /** Dónde se guardan los resultados (`<home>/evals`). */
  storeDir: string;
  random?: () => number;
  newId?: () => string;
  now?: () => number;
  timeoutMs?: number;
};

/**
 * Compara dos variantes de un soul.md a ciegas (SPEC §10, playbook de eval de pstack):
 * - cada variante hace la misma tarea en una carpeta limpia, sin memoria, sin saber que se la evalúa;
 * - el juez ve las respuestas con etiquetas neutras en orden aleatorio, nunca los souls ni los nombres;
 * - la puntuación se traduce de vuelta a las variantes y se guarda con el mapeo, para poder auditarlo.
 */
export class EvalRunner {
  constructor(private readonly d: EvalRunnerDeps) {}

  async run(req: EvalRequest): Promise<EvalResult> {
    if (req.variants.length !== 2) throw new DomainError("invalid", "Eval requires exactly 2 variants.");
    const base = this.requirePersona(req.basePersonaId);
    const judge = this.requirePersona(req.judgePersonaId);
    const outputs: OnceResult[] = [];
    for (const variant of req.variants) {
      outputs.push(await this.runCandidate(base, variant, req));
    }

    const judged = await blindJudge(
      (prompt) => askPersona(judge, prompt, this.d.runtimes, this.d.roles, this.d.timeoutMs),
      { rubric: req.rubric, task: req.task, outputs: outputs.map((o) => o.text), random: this.d.random },
    );
    const blindMapping = Object.fromEntries(Object.entries(judged.mapping).map(([neutral, i]) => [neutral, req.variants[i]!.label]));
    const scores = req.variants.map((variant, i) => ({
      label: variant.label, ...judged.scores[i]!, output: outputs[i]!.text, outcome: outputs[i]!.outcome,
    })) as [VariantScore, VariantScore];

    const result: EvalResult = {
      id: (this.d.newId ?? (() => crypto.randomUUID()))(),
      createdAt: (this.d.now ?? Date.now)(),
      basePersonaId: req.basePersonaId,
      judgePersonaId: req.judgePersonaId,
      task: req.task,
      rubric: req.rubric,
      scores,
      winner: judged.winner === "tie" ? "tie" : req.variants[judged.winner]!.label,
      blindMapping,
      judgeRaw: judged.raw,
    };
    mkdirSync(this.d.storeDir, { recursive: true });
    writeFileSync(join(this.d.storeDir, `${result.id}.json`), JSON.stringify(result, null, 2));
    return result;
  }

  /** Lista las últimas corridas guardadas en `<home>/evals/*.json` (opcionalmente filtradas por persona). */
  list(personaId?: string): EvalResult[] {
    if (!existsSync(this.d.storeDir)) return [];
    const results: EvalResult[] = [];
    for (const file of readdirSync(this.d.storeDir)) {
      if (!file.endsWith(".json")) continue;
      try {
        const parsed = EvalResultSchema.safeParse(JSON.parse(readFileSync(join(this.d.storeDir, file), "utf8")));
        if (parsed.success && (!personaId || parsed.data.basePersonaId === personaId)) results.push(parsed.data);
      } catch {
        // Ignora archivos corruptos o a medio escribir.
      }
    }
    return results.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  }

  private runCandidate(base: Persona, variant: SoulVariant, req: EvalRequest): Promise<OnceResult> {
    const dir = this.cleanDir(req.files);
    // Misma configuración que la base; cambia solo el soul. Sin memoria, para que no contamine.
    const candidate: Persona = { ...base, soul: variant.soul, memoryIndex: "", memoryDir: join(dir, ".memory") };
    return runOnce(this.d.runtimes.get(candidate.runtime), onceSpec(candidate, dir, this.d.roles), req.task, { timeoutMs: this.d.timeoutMs });
  }

  /** Carpeta temporal limpia, solo con los archivos de la tarea. */
  private cleanDir(files: Record<string, string> = {}): string {
    const dir = mkdtempSync(join(tmpdir(), "potion-task-"));
    for (const [rel, content] of Object.entries(files)) {
      if (rel.includes("..")) throw new DomainError("invalid_path", `Ruta de archivo de tarea no permitida: ${rel}`);
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), content);
    }
    return dir;
  }

  private requirePersona(id: string): Persona {
    const p = this.d.personas.get(id);
    if (!p) throw new DomainError("not_found", `Persona "${id}" not found.`);
    return p;
  }
}

/** Un turno aislado de [persona] en [dir]: su prompt de rol, sin herramientas del hub. Lo usan las evals y la arena. */
export function onceSpec(persona: Persona, dir: string, roles: Pick<RoleRepository, "get">) {
  return { persona, settings: settingsFor(persona), projectDir: dir, systemPromptAppend: composePersonaPrompt(persona, roles.get(persona.role)), hubTools: [] };
}

/** Una pregunta suelta a una persona, en una carpeta vacía (el juez de la arena y los evals). */
export async function askPersona(
  persona: Persona | null,
  prompt: string,
  runtimes: Pick<RuntimeRegistry, "get">,
  roles: Pick<RoleRepository, "get">,
  timeoutMs?: number,
): Promise<string> {
  if (!persona) throw new DomainError("not_found", "The judge persona doesn't exist.");
  const r = await runOnce(runtimes.get(persona.runtime), onceSpec(persona, mkdtempSync(join(tmpdir(), "potion-judge-")), roles), prompt, { timeoutMs });
  if (r.outcome !== "success") throw new DomainError("invalid", `The judge didn't answer (${r.outcome}).`);
  return r.text;
}
