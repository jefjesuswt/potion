// Corre los gates de .potion/harness.json desde la terminal, con el mismo runner que usa el hub.
//   bun hub/scripts/run-gates.ts [--on turn|review] [--gate "<nombre>"]... [--project <dir>]
// Sin filtros corre todos. Con --on y/o --gate corre la unión de lo que coincida, en el orden del harness.
// Lo usa el hook pre-push (.githooks/pre-push).
import { resolve } from "node:path";
import { bunSpawn, runGates } from "../src/gates/gate-runner.ts";
import { harnessFile, type Harness } from "../src/gates/harness.ts";

export type GateFilter = { on: string[]; names: string[] };

export function parseArgs(argv: string[]): GateFilter & { project: string } {
  const f = { on: [] as string[], names: [] as string[], project: "." };
  for (let i = 0; i < argv.length; i++) {
    const value = argv[i + 1];
    if (argv[i] === "--on" && value) (f.on.push(value), i++);
    else if (argv[i] === "--gate" && value) (f.names.push(value), i++);
    else if (argv[i] === "--project" && value) ((f.project = value), i++);
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  return f;
}

/** Los gates que pide el filtro. Un nombre que no existe en el harness es un error, no un pase silencioso. */
export function selectGates(harness: Harness, f: GateFilter): Harness {
  const missing = f.names.filter((n) => !harness.gates.some((g) => g.name === n));
  if (missing.length) throw new Error(`No gate named ${missing.map((n) => `"${n}"`).join(", ")} in .potion/harness.json.`);
  if (!f.on.length && !f.names.length) return harness;
  return { ...harness, gates: harness.gates.filter((g) => f.names.includes(g.name) || g.on.some((s) => f.on.includes(s))) };
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const project = resolve(args.project);
  const harness = harnessFile.load(project);
  if (!harness) {
    console.error(`No .potion/harness.json in ${project}.`);
    return 1;
  }
  const selected = selectGates(harness, args);
  const started = Date.now();
  let printed = 0;
  const r = await runGates(selected, project, bunSpawn, (steps) => {
    for (; printed < steps.length && steps[printed].status !== "running" && steps[printed].status !== "pending"; printed++) {
      const s = steps[printed];
      const secs = ((s.durationMs ?? 0) / 1000).toFixed(1);
      console.log(`${s.status === "passed" ? "✓" : "✗"} ${s.name} (${secs}s)`);
      if (s.status === "failed" && s.output) console.log(s.output);
    }
  });
  const total = ((Date.now() - started) / 1000).toFixed(1);
  console.log(r.passed ? `Gates OK: ${selected.gates.length} in ${total}s.` : "Gates failed.");
  return r.passed ? 0 : 1;
}

if (import.meta.main) process.exit(await main());
