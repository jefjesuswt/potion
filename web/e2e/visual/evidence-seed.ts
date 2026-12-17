// Tarjeta del visor de evidencia (pipeline.md W9-W11): cuerpo largo, para que
// el detalle tenga scroll, y un archivo real de cada clase en el HOME del hub.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const EVIDENCE_CARD = "c41f7a20-5d3e-4b8a-9c66-1e2f3a4b5c6d";
export const LOG_LINES = 400;

/** `missing` es la ruta del log que aún no existe: el test lo crea para probar el reintento. */
export function seedEvidence(home: string): { missing: string } {
  const dir = join(home, "runs", "evidence");
  mkdirSync(dir, { recursive: true });
  copyFileSync(resolve(HERE, "../../../docs/visual/compose/home-dark-phone.png"), join(dir, "home-dark-phone.png"));
  copyFileSync(join(HERE, "fixtures/login-flow.webm"), join(dir, "login-flow.webm"));
  writeFileSync(
    join(dir, "gates-passed.log"),
    Array.from({ length: LOG_LINES }, (_, i) => `${String(i + 1).padStart(3)}  ✓ login.test.ts > rejects a malformed email, case ${i + 1} [${(i % 9) + 1} ms]`).join("\n"),
  );
  writeFileSync(join(dir, "playwright-trace.zip"), "PK\x05\x06" + "\0".repeat(18));
  writeFileSync(join(dir, "full-output.log"), `${"x".repeat(99)}\n`.repeat(2_100));
  const missing = join(dir, "gates-failed.log");
  const now = Date.now();
  const files = [
    ["screenshot", "home-dark-phone.png"], ["log", "gates-passed.log"], ["video", "login-flow.webm"],
    ["trace", "playwright-trace.zip"], ["log", "gates-failed.log"], ["log", "full-output.log"],
  ] as const;
  const card = {
    id: EVIDENCE_CARD,
    projectDir: "/home/user/coding/demo-app",
    environment: "/home/user/coding/demo-app",
    title: "Login validates the email",
    body: "The login form rejects malformed emails before calling the hub. ".repeat(30),
    feature: "login",
    status: "in_progress",
    assignees: ["kai"],
    evidence: files.map(([kind, name], i) => ({ id: `ev-${i}`, path: join(dir, name), kind, addedBy: { kind: "session", sessionId: "s-demo", personaId: "kai" }, addedAt: now - 600_000 })),
    verdicts: [],
    comments: [],
    createdAt: now - 3_600_000,
    updatedAt: now - 60_000,
  };
  const q = (v: string) => `'${v.replace(/'/g, "''")}'`;
  const sql = `INSERT INTO cards (id, project_dir, status, data, updated_at) VALUES (${q(card.id)}, ${q(card.projectDir)}, ${q(card.status)}, ${q(JSON.stringify(card))}, ${card.updatedAt});`;
  const res = spawnSync("sqlite3", [join(home, "hub.sqlite")], { input: sql, encoding: "utf8" });
  if (res.status !== 0) throw new Error(`sqlite: ${res.stderr}`);
  return { missing };
}
