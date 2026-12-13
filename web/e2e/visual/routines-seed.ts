// Rutinas de las capturas J7 (rutinas.md, datos de prueba): las mismas que pinta
// el test de Compose `RoutinesShotsTest` (app/ui/src/desktopTest/…/routines/),
// que saca docs/visual/compose/routines-*.png. Si cambian aquí, cambian allí.
// «Dependency audit» (Kai, días laborables con zona y comandos, 5 éxitos),
// «Repo status» (Vera, fallando: dos errores seguidos), «Weekly cleanup» (Kai,
// viernes, edita, sin corridas), «Gates check» (Kai, cada 2 h, pausada) y
// «Nightly smoke» (Rex, una vez, en marcha). Ninguna activa vence durante la
// prueba: el reloj del hub (30 s) no lanza nada. Las próximas corridas son
// desfases fijos (los mismos en RoutinesShotsTest) para que la pareja coincida.
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const ENV = "/home/user/coding/demo-app";
const MIN = 60_000;
const H = 60 * MIN;

type Status = "running" | "success" | "error" | "interrupted" | "missed";

export function seedRoutines(home: string, now = Date.now()): void {
  const routines = [
    {
      id: "rt-deps",
      name: "Dependency audit",
      personaId: "kai",
      projectDir: ENV,
      prompt: "Check outdated dependencies and open a card if a major bump is pending.",
      schedule: { kind: "cron", expr: "0 9 * * 1-5" },
      enabled: true,
      timezone: "America/Caracas",
      access: { edits: false, web: false, commands: ["npm outdated", "git status"] },
      missedRuns: "run_once",
      notify: "on_failure",
      nextRunAt: now + 2 * H + 5 * MIN,
      runs: [0, 1, 2, 3, 4].map((d) => ({ status: "success" as Status, at: now - 14 * H - d * 24 * H, ms: 42_000, summary: "2 minor bumps, nothing risky" })),
    },
    {
      id: "rt-repo",
      name: "Repo status",
      personaId: "vera",
      projectDir: ENV,
      prompt: "Run git status and summarize uncommitted changes.",
      schedule: { kind: "cron", expr: "30 8 * * 1-5" },
      enabled: true,
      timezone: "Europe/Madrid",
      access: { edits: false, web: false, commands: ["git status", "git log"] },
      missedRuns: "skip",
      notify: "always",
      nextRunAt: now + 20 * H,
      runs: [
        { status: "error" as Status, at: now - 3 * H, ms: 8_000, error: "git log: not allowed with a pipe" },
        { status: "error" as Status, at: now - 27 * H, ms: 6_000, error: "git log: not allowed with a pipe" },
        { status: "missed" as Status, at: now - 51 * H, ms: 0 },
        { status: "success" as Status, at: now - 75 * H, ms: 12_000, summary: "Clean tree" },
      ],
    },
    {
      id: "rt-cleanup",
      name: "Weekly cleanup",
      personaId: "kai",
      projectDir: null,
      prompt: "Delete merged worktree branches older than two weeks.",
      schedule: { kind: "weekly", dayOfWeek: 5, hour: 17, minute: 30 },
      enabled: true,
      timezone: null,
      access: { edits: true, web: false, commands: [] },
      missedRuns: "run_once",
      notify: "on_failure",
      nextRunAt: now + 3 * 24 * H,
      runs: [],
    },
    {
      id: "rt-gates",
      name: "Gates check",
      personaId: "kai",
      projectDir: ENV,
      prompt: "Run the quick gates and report anything that fails.",
      schedule: { kind: "interval", everyMinutes: 120 },
      enabled: false,
      timezone: null,
      access: { edits: false, web: true, commands: ["bun test"] },
      missedRuns: "run_once",
      notify: "never",
      nextRunAt: null,
      runs: [
        { status: "error" as Status, at: now - 30 * H, ms: 95_000, error: "2 tests failed" },
        { status: "success" as Status, at: now - 32 * H, ms: 61_000, summary: "All green" },
      ],
    },
    {
      id: "rt-smoke",
      name: "Nightly smoke",
      personaId: "rex",
      projectDir: ENV,
      prompt: "Open the app, sign in and check the board loads.",
      schedule: { kind: "once", at: now - 2 * MIN },
      enabled: true,
      timezone: null,
      access: { edits: false, web: true, commands: [] },
      missedRuns: "run_once",
      notify: "on_failure",
      nextRunAt: null,
      runs: [{ status: "running" as Status, at: now - 2 * MIN, ms: null as number | null }],
    },
  ];
  const q = (v: string) => `'${v.replace(/'/g, "''")}'`;
  const sql: string[] = [];
  routines.forEach(({ runs, ...r }, i) => {
    const last = runs[0];
    const data = {
      ...r,
      lastRunAt: last ? last.at : null,
      lastStatus: last ? last.status : null,
      recent: [],
      failureStreak: 0,
      lastSummary: null,
      lastDurationMs: null,
      createdAt: now - 30 * 24 * H + i * MIN,
      updatedAt: now - H,
    };
    sql.push(
      `INSERT INTO routines (id, persona_id, data, next_run_at, updated_at) VALUES (${q(r.id)}, ${q(r.personaId)}, ${q(JSON.stringify(data))}, ${r.nextRunAt ?? "NULL"}, ${data.updatedAt});`,
    );
    runs.forEach((run, k) => {
      const row = {
        id: `${r.id}-run-${k}`,
        routineId: r.id,
        sessionId: null,
        trigger: k === 0 && r.id === "rt-smoke" ? "manual" : "schedule",
        status: run.status,
        startedAt: run.at,
        endedAt: run.status === "running" ? null : run.at + (run.ms ?? 0),
        summary: "summary" in run ? run.summary : null,
        error: "error" in run ? run.error : null,
      };
      sql.push(`INSERT INTO routine_runs (id, routine_id, started_at, data) VALUES (${q(row.id)}, ${q(r.id)}, ${run.at}, ${q(JSON.stringify(row))});`);
    });
  });
  const res = spawnSync("sqlite3", [join(home, "hub.sqlite"), sql.join("\n")], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`sqlite: ${res.stderr}`);
}
