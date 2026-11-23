import { settingsFor } from "../sessions/session-service.ts";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Persona } from "../personas/persona.ts";
import type { PersonaRepository } from "../personas/persona-repository.ts";
import { composePersonaPrompt } from "../personas/prompt-composer.ts";
import type { RoleRepository } from "../roles/role-repository.ts";
import type { RuntimeRegistry } from "../runtime/runtime-registry.ts";
import { runOnce, type OnceResult } from "../runtime/run-once.ts";
import { DomainError } from "../shared/domain-error.ts";

export type SoulVariant = { label: string; soul: string };

export type EvalRequest = {
  /** Lo que se le pide a cada candidata, tal cual. Debe sonar a una tarea normal (nunca "eval" ni "candidata"). */
  task: string;
  /** Archivos que la tarea necesita, copiados a cada carpeta limpia: { "ruta/relativa": "contenido" }. */
  files?: Record<string, string>;
  /** Persona cuya configuración (modelo, runtime, rol) usan las candidatas; solo cambia el soul. */
  basePersonaId: string;
  variants: [SoulVariant, SoulVariant];
  /** Persona que juzga (p. ej. el revisor con opencode). */
  judgePersonaId: string;
  rubric: string;
};

export type VariantScore = { label: string; score: number; reason: string; output: string; outcome: OnceResult["outcome"] };

export type EvalResult = {
  id: string;
  createdAt: number;
  task: string;
  rubric: string;
  scores: [VariantScore, VariantScore];
  winner: string | "tie";
  /** Qué etiqueta neutra vio el juez para cada variante (para auditar el ciego). */
  blindMapping: Record<string, string>;
  judgeRaw: string;
};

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

const NEUTRAL = ["A", "B"] as const;

/**
 * Compara dos variantes de un soul.md a ciegas (SPEC §10, playbook de eval de pstack):
 * - cada variante hace la misma tarea en una carpeta limpia, sin memoria, sin saber que se la evalúa;
 * - el juez ve las respuestas con etiquetas neutras en orden aleatorio, nunca los souls ni los nombres;
 * - la puntuación se traduce de vuelta a las variantes y se guarda con el mapeo, para poder auditarlo.
 */
export class EvalRunner {
  constructor(private readonly d: EvalRunnerDeps) {}

  async run(req: EvalRequest): Promise<EvalResult> {
    const base = this.requirePersona(req.basePersonaId);
    const judge = this.requirePersona(req.judgePersonaId);
    const outputs: OnceResult[] = [];
    for (const variant of req.variants) {
      outputs.push(await this.runCandidate(base, variant, req));
    }

    const order = (this.d.random ?? Math.random)() < 0.5 ? [0, 1] : [1, 0];
    const blindMapping = Object.fromEntries(order.map((variantIndex, i) => [NEUTRAL[i]!, req.variants[variantIndex]!.label]));
    const judged = await runOnce(this.d.runtimes.get(judge.runtime), this.spec(judge, this.cleanDir()), this.judgePrompt(req, order.map((i) => outputs[i]!.text)), {
      timeoutMs: this.d.timeoutMs,
    });
    const verdict = parseJudgement(judged.text);

    const scores = req.variants.map((variant, variantIndex) => {
      const neutral = NEUTRAL[order.indexOf(variantIndex)]!;
      const s = verdict[neutral];
      return { label: variant.label, score: s.score, reason: s.reason, output: outputs[variantIndex]!.text, outcome: outputs[variantIndex]!.outcome };
    }) as [VariantScore, VariantScore];

    const result: EvalResult = {
      id: (this.d.newId ?? (() => crypto.randomUUID()))(),
      createdAt: (this.d.now ?? Date.now)(),
      task: req.task,
      rubric: req.rubric,
      scores,
      winner: verdict.winner === "tie" ? "tie" : blindMapping[verdict.winner]!,
      blindMapping,
      judgeRaw: judged.text,
    };
    mkdirSync(this.d.storeDir, { recursive: true });
    writeFileSync(join(this.d.storeDir, `${result.id}.json`), JSON.stringify(result, null, 2));
    return result;
  }

  private runCandidate(base: Persona, variant: SoulVariant, req: EvalRequest): Promise<OnceResult> {
    const dir = this.cleanDir(req.files);
    // Misma configuración que la base; cambia solo el soul. Sin memoria, para que no contamine.
    const candidate: Persona = { ...base, soul: variant.soul, memoryIndex: "", memoryDir: join(dir, ".memory") };
    return runOnce(this.d.runtimes.get(candidate.runtime), this.spec(candidate, dir), req.task, { timeoutMs: this.d.timeoutMs });
  }

  private spec(persona: Persona, dir: string) {
    return { persona, settings: settingsFor(persona), projectDir: dir, systemPromptAppend: composePersonaPrompt(persona, this.d.roles.get(persona.role)), hubTools: [] };
  }

  private judgePrompt(req: EvalRequest, blindOutputs: string[]): string {
    return [
      "Compara dos respuestas a la misma tarea con esta rúbrica. Sé exigente: una rúbrica fácil infla las notas.",
      `## Rúbrica\n${req.rubric}`,
      `## Tarea\n${req.task}`,
      ...blindOutputs.map((o, i) => `## Respuesta ${NEUTRAL[i]}\n${o || "(sin respuesta)"}`),
      "## Formato",
      'Responde SOLO con un objeto JSON, sin texto alrededor: {"A":{"score":0-10,"reason":"..."},"B":{"score":0-10,"reason":"..."},"winner":"A"|"B"|"tie"}',
    ].join("\n\n");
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

type Judgement = { A: { score: number; reason: string }; B: { score: number; reason: string }; winner: "A" | "B" | "tie" };

/** Saca el último objeto JSON de la respuesta del juez y lo valida. Si no cumple, error claro. */
export function parseJudgement(text: string): Judgement {
  for (const raw of jsonObjects(text).reverse()) {
    try {
      const j = JSON.parse(raw) as Judgement;
      const ok = (s: unknown) => typeof (s as { score?: unknown })?.score === "number" && (s as { score: number }).score >= 0 && (s as { score: number }).score <= 10;
      if (ok(j.A) && ok(j.B) && ["A", "B", "tie"].includes(j.winner)) return j;
    } catch {
      // probar el siguiente
    }
  }
  throw new DomainError("invalid", `El juez no devolvió el JSON pedido: ${text.slice(0, 200)}`);
}

/** Objetos JSON de nivel superior dentro de un texto, contando llaves (respeta llaves dentro de strings). */
function jsonObjects(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"' && depth > 0) inString = true;
    else if (c === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (c === "}" && depth > 0 && --depth === 0) out.push(text.slice(start, i + 1));
  }
  return out;
}
