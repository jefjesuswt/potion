// Seeds a running hub with a realistic demo, for verification passes and documentation screenshots.
//   bun scripts/demo-seed.ts <port> <token> <workdir> [--turns]
// Creates the user profile, 4 personas with memory, a git project with gates, the board (seed-board.ts) and two
// routines. With --turns it also starts 4 short sessions on Haiku (cheap) that leave a finished chat, a pending
// permission, a question for the user and a plan to review.
import { mkdirSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { HubClient } from "../src/client/hub-client.ts";

const [port, token, work, ...flags] = process.argv.slice(2);
if (!port || !token || !work) throw new Error("usage: demo-seed.ts <port> <token> <workdir> [--turns]");
const turns = flags.includes("--turns");

const hub = await HubClient.connect(`ws://127.0.0.1:${port}/ws`);
await hub.request("hello", { token });
const req = (type: Parameters<HubClient["request"]>[0], payload: Record<string, unknown>) => hub.request(type, payload);

// 1. Who the user is (USER.md, shared by every persona).
await req("user.save", {
  text: "Soy Jeff, desarrollador. Prefiero respuestas cortas y en español. Trabajo con Kotlin, Rust y TypeScript. Antes de dar algo por hecho, quiero evidencia.",
});

// 2. Personas: Kai and Rex come from personas.example; Ada and Vera are created here.
const existing = new Set(((await req("personas.list", {})) as { id: string }[]).map((p) => p.id));
// Idempotent: a persona that already exists is updated, not created again.
const persona = (p: Record<string, unknown>, soul: string, memory: string, create: boolean) =>
  req("persona.save", {
    create: create && !existing.has(String(p.id)),
    profile: { runtime: "claude", effort: "medium", permissionMode: "default", tools: { allow: [], deny: [] }, maxTurns: 60, soul, memory, ...p },
  });
await persona(
  { id: "ada", name: "Ada", role: "coordinador", model: "sonnet", color: "purple" },
  "Coordinas al equipo: repartes tarjetas, sigues su avance y no programas tú.",
  "- El usuario quiere evidencia antes de dar algo por hecho.\n- demo-app usa gates en .potion/harness.json.\n",
  true,
);
await persona(
  { id: "vera", name: "Vera", role: "verificador", model: "haiku", color: "amber" },
  "Verificas el trabajo de otros contra la app real y su feature map. Sin evidencia no hay PASS.",
  "- En Android, pulsa por test tag, no por coordenadas.\n",
  true,
);
const kai = (await req("persona.get", { personaId: "kai" })) as Record<string, unknown>;
await persona({ ...kai }, String(kai.soul ?? ""), "- demo-app: TypeScript, sin dependencias.\n- Los commits van en español.\n- Pide permiso antes de tocar git.\n", false);

// 3. A small git project with gates.
const proj = join(work, "demo-app");
if (!existsSync(join(proj, ".git"))) {
  mkdirSync(join(proj, "src"), { recursive: true });
  mkdirSync(join(proj, ".potion"), { recursive: true });
  writeFileSync(join(proj, "README.md"), "# demo-app\n\nUna lista de tareas mínima para probar Potion: añadir, completar y borrar tareas.\n");
  writeFileSync(join(proj, "src/app.ts"), "export type Task = { id: number; title: string; done: boolean };\n\nexport function add(tasks: Task[], title: string): Task[] {\n  return [...tasks, { id: tasks.length + 1, title, done: false }];\n}\n");
  const git = (...a: string[]) => Bun.spawnSync(["git", "-C", proj, ...a], { stdout: "ignore", stderr: "ignore" });
  git("init", "-q", "-b", "main");
  git("-c", "user.name=Demo", "-c", "user.email=demo@example.com", "add", "-A");
  git("-c", "user.name=Demo", "-c", "user.email=demo@example.com", "commit", "-q", "-m", "Primera versión de demo-app");
}

// 4. The board: the scenario of seed-board.ts (cards in every column, evidence, a FAIL verdict).
const image = join(import.meta.dir, "../../design/icon/potion-icon-512.png");
const seeded = (await req("board.get", { projectDir: proj })) as { cards?: unknown[] };
if (!seeded.cards?.length) {
  const r = Bun.spawnSync(["bun", join(import.meta.dir, "seed-board.ts"), `ws://127.0.0.1:${port}/ws`, token, proj, image], { stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`seed-board failed: ${r.stderr.toString()}`);
}

// Gates go in after the board: seed-board walks cards through review, and with a harness the hub (rightly)
// requires green gates for that.
if (!existsSync(join(proj, ".potion/harness.json"))) {
  writeFileSync(
    join(proj, ".potion/harness.json"),
    JSON.stringify({ gates: [{ name: "readme", run: "test -f README.md", on: ["turn", "review"] }, { name: "typecheck", run: "test -f src/app.ts", timeoutSec: 60 }] }, null, 2) + "\n",
  );
  Bun.spawnSync(["git", "-C", proj, "add", ".potion/harness.json"], { stdout: "ignore" });
  Bun.spawnSync(["git", "-C", proj, "-c", "user.name=Demo", "-c", "user.email=demo@example.com", "commit", "-qm", "Gates del proyecto"], { stdout: "ignore" });
}

// 5. Routines.
const routines = (await req("routines.list", {})) as unknown[];
if (!routines.length) {
  await req("routine.save", { routine: { name: "Revisar dependencias", personaId: "kai", projectDir: proj, prompt: "Mira si hay dependencias desactualizadas y resume en tres líneas.", schedule: { kind: "daily", hour: 9, minute: 0 } } });
  await req("routine.save", { routine: { name: "Resumen semanal", personaId: "ada", projectDir: proj, prompt: "Resume lo que avanzó el tablero esta semana.", schedule: { kind: "weekly", dayOfWeek: 5, hour: 17, minute: 30 } } });
}

// 6. Short real turns on Haiku: they leave the states the docs show (chat, permission, question, plan).
if (turns) {
  const start = (personaId: string, title: string, text: string, extra: Record<string, unknown> = {}) =>
    req("session.start", { personaId, projectDir: proj, title, text, model: "haiku", ...extra });
  await start("kai", "De qué va demo-app", "Lee README.md y src/app.ts y dime en dos frases de qué va el proyecto. No ejecutes comandos.");
  await start("kai", "Contar commits", "Ejecuta `git log --oneline` con Bash y dime cuántos commits hay.");
  await start("vera", "Qué verificamos", "Antes de hacer nada, pregúntame con AskUserQuestion qué plataforma quiero verificar: Android o escritorio. Espera mi respuesta.");
  await start("ada", "Plan: modo oscuro", "Planifica cómo añadir un modo oscuro a demo-app. Solo el plan, no lo implementes.", { permissionMode: "plan" });
}

console.log(`demo seeded in ${proj}${turns ? " (4 sessions started on Haiku)" : ""}`);
process.exit(0);
