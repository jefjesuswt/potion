// Compara dos soul.md a ciegas con un juez (p. ej. el revisor en opencode). Lee personas de $POTION_HOME.
//   bun scripts/eval-souls.ts --base kai --judge rex --task tarea.md --a soul-a.md --b soul-b.md --rubric "Claridad, exactitud, brevedad"
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { loadConfig } from "../src/config/config.ts";
import { EvalRunner } from "../src/evals/eval-runner.ts";
import { PersonaRepository } from "../src/personas/persona-repository.ts";
import { RoleRepository } from "../src/roles/role-repository.ts";
import { ClaudeRuntime } from "../src/runtime/claude/claude-runtime.ts";
import { OpencodeRuntime } from "../src/runtime/opencode/opencode-runtime.ts";
import { RuntimeRegistry } from "../src/runtime/runtime-registry.ts";
import { findExecutable } from "../src/shared/find-executable.ts";

const { values: a } = parseArgs({
  options: {
    base: { type: "string" },
    judge: { type: "string" },
    task: { type: "string" },
    a: { type: "string" },
    b: { type: "string" },
    rubric: { type: "string", default: "Claridad, exactitud y brevedad. Penaliza el relleno." },
  },
});
for (const k of ["base", "judge", "task", "a", "b"] as const) if (!a[k]) throw new Error(`falta --${k}`);
const text = (v: string) => (existsSync(v) ? readFileSync(v, "utf8") : v);

const config = loadConfig();
const opencode = config.opencodeExecutable ?? Bun.which("opencode");
const runner = new EvalRunner({
  personas: new PersonaRepository(config.personasDir),
  roles: new RoleRepository([join(config.home, "roles"), join(import.meta.dir, "../../roles")]),
  runtimes: new RuntimeRegistry({
    claude: new ClaudeRuntime({ executable: config.claudeExecutable ?? findExecutable("claude"), settingSources: [] }),
    ...(opencode ? { opencode: new OpencodeRuntime({ executable: opencode }) } : {}),
  }),
  storeDir: join(config.home, "evals"),
});

const result = await runner.run({
  task: text(a.task!),
  basePersonaId: a.base!,
  variants: [
    { label: a.a!, soul: text(a.a!) },
    { label: a.b!, soul: text(a.b!) },
  ],
  judgePersonaId: a.judge!,
  rubric: a.rubric!,
});

console.log(`\nGanadora: ${result.winner}   (el juez vio A = ${result.blindMapping.A}, B = ${result.blindMapping.B})`);
for (const s of result.scores) console.log(`- ${s.label}: ${s.score}/10 — ${s.reason}`);
console.log(`Resultado completo: ${join(config.home, "evals", `${result.id}.json`)}`);
