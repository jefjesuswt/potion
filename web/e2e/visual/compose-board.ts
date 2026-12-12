// Tarjetas de las capturas Compose del tablero (docs/visual/compose/board-*.png
// y card-detail-*.png): «Drawer de personas» (en curso, Kai y Vera, 3
// evidencias y un FAIL tuyo), «Pantalla de login» (en curso), «Pantalla de
// ajustes» (ready) y «Notificaciones push con acciones» (backlog), cada una dos
// veces como en el hub de demo de Compose (All 8 · Backlog 2 · Ready 2 · In progress 4).
import { spawnSync } from "node:child_process";
import { join } from "node:path";

export const DRAWER_ID = "2869e4e8-6a1f-4c55-9d2e-0b7f3c1a5e01";
const ENV = "/home/user/coding/demo-app";

export function seedBoard(home: string): void {
  const now = Date.now();
  const min = 60_000;
  const kai = { kind: "session", sessionId: "s-demo", personaId: "kai" };
  const base = (id: string, title: string, status: string, at: number, extra: Record<string, unknown> = {}) => ({
    id,
    projectDir: ENV,
    environment: ENV,
    title,
    body: "",
    status,
    assignees: [] as string[],
    evidence: [] as unknown[],
    verdicts: [] as unknown[],
    comments: [] as unknown[],
    createdAt: at - 60 * min,
    updatedAt: at,
    ...extra,
  });
  const set = (n: number, drawerId: string) => {
    const t = now - n * 20 * min;
    return [
      base(drawerId, "Drawer de personas", "in_progress", t - 1 * min, {
        feature: "drawer",
        body: "La fila de una persona esperando permiso tiene que verse en tema oscuro.",
        assignees: ["kai", "vera"],
        evidence: [
          { id: `ev-${n}-1`, path: ".potion/runs/drawer/login-after.png", kind: "screenshot", addedBy: kai, addedAt: t - 12 * min },
          { id: `ev-${n}-2`, path: ".potion/runs/drawer/login-flow.mp4", kind: "video", addedBy: kai, addedAt: t - 12 * min },
          { id: `ev-${n}-3`, path: ".potion/runs/drawer/decisions.tsv", kind: "log", addedBy: kai, addedAt: t - 12 * min },
        ],
        verdicts: [
          { id: `v-${n}`, verdict: "FAIL", reason: "El estado 'esperando permiso' no se distingue en modo oscuro", evidenceIds: [], by: { kind: "human" }, createdAt: now - 8 * min },
        ],
      }),
      base(`7c1d0a52-0000-4000-8000-00000000000${n}`, "Pantalla de login", "in_progress", t - 2 * min, { feature: "login", assignees: ["kai"] }),
      base(`a3e9b6f4-0000-4000-8000-00000000000${n}`, "Pantalla de ajustes", "ready", t - 3 * min, { feature: "settings", assignees: ["kai"] }),
      base(`5b8c2d11-0000-4000-8000-00000000000${n}`, "Notificaciones push con acciones", "backlog", t - 4 * min),
    ];
  };
  const cards = [...set(0, DRAWER_ID), ...set(1, "9f2a7d30-6a1f-4c55-9d2e-0b7f3c1a5e02")];
  const q = (v: string) => `'${v.replace(/'/g, "''")}'`;
  const sql = cards.map((c) => `INSERT INTO cards (id, project_dir, status, data, updated_at) VALUES (${q(c.id)}, ${q(ENV)}, ${q(c.status)}, ${q(JSON.stringify(c))}, ${c.updatedAt});`);
  const res = spawnSync("sqlite3", [join(home, "hub.sqlite"), sql.join("\n")], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`sqlite: ${res.stderr}`);
}
