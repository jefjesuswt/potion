// J4 (tarjeta 4fa2b48c): sesiones sueltas y tareas de agentes contra
// docs/visual/compose/sessions-*.png y agent-tasks-*.png (teléfono y tableta,
// claro y oscuro, mismos datos). El hilo agente↔agente, la nueva sesión, la
// lectura de una suelta y tus chats archivados no tienen captura Compose: van
// como evidencia extra a .potion/runs/<tarjeta>/.
import { expect, test, type Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { COMBOS, DEVICES, shoot, startComposeHub, type ComposeHub } from "./visual/compose-hub.ts";

let hub: ComposeHub;
test.beforeAll(async () => {
  hub = await startComposeHub({ loose: true });
  seedTasks(hub.home);
});
test.afterAll(() => hub?.stop());

/** La tarea de agent-tasks-*.png: «Plan: modo oscuro», de Ada, parada, lanzada por Kai;
 * más una conversación en el hilo y un chat tuyo archivado (parado hace 9 días). */
function seedTasks(home: string): void {
  const now = Date.now();
  const min = 60_000;
  const ev = (id: string, ts: number, e: Record<string, unknown>) =>
    `INSERT INTO events (session_id, ts, event) VALUES ('${id}', ${ts}, '${JSON.stringify(e).replace(/'/g, "''")}');`;
  const sql = [
    `UPDATE sessions SET persona_id='ada', title='Plan: modo oscuro', state='stopped', updated_at=${now - 5 * min} WHERE id='s-task';`,
    `DELETE FROM events WHERE session_id='s-task';`,
    ev("s-task", now - 9 * min, { kind: "user_message", text: "Haz un plan para el modo oscuro de demo-app: qué pantallas cambian y en qué orden.", mode: "steer" }),
    ev("s-task", now - 7 * min, { kind: "text", messageId: "m-t1", text: "Plan en tres pasos: 1) tokens de color en el tema, 2) lista de tareas y formulario, 3) capturas en claro y oscuro. Empiezo por los tokens." }),
    ev("s-task", now - 5 * min, { kind: "text", messageId: "m-t2", text: "Listo el plan. Lo dejo en la tarjeta para que Kai lo implemente." }),
    `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES ('s-old', 'kai', 'persona', 'claude', NULL, '/home/user/coding/demo-app', '/home/user/coding/demo-app', 'you', 'Borrar tareas completadas', 'stopped', NULL, NULL, 'haiku', NULL, 'default', ${now - 9 * 1440 * min}, ${now - 9 * 1440 * min}, 0);`,
    ev("s-old", now - 9 * 1440 * min, { kind: "text", messageId: "m-old", text: "Hecho: el botón «Clear completed» borra las tareas completadas." }),
  ];
  const res = spawnSync("sqlite3", [join(home, "hub.sqlite"), sql.join("\n")], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`sqlite: ${res.stderr}`);
}

const noNative = async (page: Page) => {
  await expect(page.locator("select")).toHaveCount(0);
  await expect(page.locator("a.board-tile__title")).toHaveCount(0);
};

for (const { device, theme } of COMBOS) {
  test.describe(`${device} ${theme}`, () => {
    test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });
    test(`sessions-${theme}-${device}`, async ({ page }) => {
      await shoot(page, hub, "/loose", "sessions", theme, device, "loose_session_row_ses_0000-5e55-4a1d-9b0b-000000001000");
      await expect(page.getByTestId("screen_back")).toBeVisible();
      await expect(page.getByTestId("loose_reload")).toBeVisible();
      await expect(page.getByTestId("loose_new")).toBeVisible();
      await expect(page.getByTestId("loose_filter_all")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("loose_filter_claude")).toHaveText("Claude Code");
      await expect(page.getByTestId("loose_filter_opencode")).toHaveText("opencode");
      const first = page.locator('[data-testid^="loose_session_row_"]').first();
      await expect(first).toContainText("RequestCard en web 1.2");
      await expect(first.getByTestId("loose_runtime_badge")).toHaveText("opencode");
      await expect(first).toContainText("potion-388a9efa");
      await expect(page.locator('[data-testid^="loose_session_row_"]').nth(3)).toContainText("No environment");
      await noNative(page);
    });
    test(`agent-tasks-${theme}-${device}`, async ({ page }) => {
      await shoot(page, hub, "/agent-sessions", "agent-tasks", theme, device, "agent_session_row_s-task");
      const row = page.getByTestId("agent_session_row_s-task");
      await expect(row).toContainText("Plan: modo oscuro");
      await expect(row).toContainText("Ada · Stopped · from Kai");
      await expect(row.locator(".kit-mascot")).toBeVisible();
      await expect(page.getByTestId("agent_sessions_filter_all")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("agent_sessions_persona")).toHaveText(["Ada", "Kai"]);
      await noNative(page);
    });
  });
}

// Pantallas sin pareja Compose: evidencia extra de la tarjeta.
const RUN = new URL("../../.potion/runs/4fa2b48c-b662-431c-b601-d4081955f362/", import.meta.url).pathname;
test.describe("extra", () => {
  test.use({ deviceScaleFactor: 2.625, reducedMotion: "reduce" });
  // Después de las parejas (no cambia agent-tasks-*): una revisión que lanza el hub,
  // cuya sesión padre ya no está (s-gone), que acaba con veredicto.
  test.beforeAll(() => {
    const now = Date.now();
    const min = 60_000;
    const ev = (id: string, ts: number, e: Record<string, unknown>) =>
      `INSERT INTO events (session_id, ts, event) VALUES ('${id}', ${ts}, '${JSON.stringify(e).replace(/'/g, "''")}');`;
    const sql = [
    // Revisión que lanza el hub (sin sesión padre) y acaba con veredicto.
    `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES ('s-review', 'rex', 'persona', 'claude', NULL, '/home/user/coding/demo-app', '/home/user/coding/demo-app', 'review', 'Review: Pantalla de login', 'stopped', NULL, 's-gone', 'haiku', NULL, 'default', ${now - 12 * min}, ${now - 8 * min}, 0);`,
    ev("s-review", now - 12 * min, { kind: "user_message", text: "Revisa la tarjeta «Pantalla de login».", mode: "steer", from: { kind: "potion", topic: "review" } }),
    ev("s-review", now - 8 * min, { kind: "text", messageId: "m-r1", text: 'El botón de entrar no tiene etiqueta y el error no se lee en oscuro.\n\n```json\n{"verdict": "FAIL", "reason": "Falta la etiqueta del botón."}\n```' }),
    ];
    const res = spawnSync("sqlite3", [join(hub.home, "hub.sqlite"), sql.join("\n")], { encoding: "utf8" });
    if (res.status !== 0) throw new Error(`sqlite: ${res.stderr}`);
  });
  for (const theme of ["light", "dark"] as const) {
    test(`thread, loose read/new, archived chats (${theme})`, async ({ page }) => {
      mkdirSync(RUN, { recursive: true });
      const go = async (path: string, wait: string) => {
        await page.setViewportSize({ width: 412, height: 915 });
        await page.goto(`${hub.httpUrl}${path}${path.includes("?") ? "&" : "?"}token=${hub.token}&theme=${theme}`);
        await expect(page.getByTestId(wait).first()).toBeVisible({ timeout: 15_000 });
        await page.evaluate(() => document.fonts.ready);
      };
      // Hilo agente↔agente: historial de los dos, Annotate y Send.
      await go("/session/s-task", "thread_view");
      await expect(page.getByTestId("thread_message").first()).toBeVisible();
      await expect(page.getByTestId("thread_send_hint")).toHaveAttribute("placeholder", "Write to Ada…");
      await expect(page.getByTestId("thread_send_btn")).toBeVisible();
      await expect(page.getByTestId("session_stopped_note")).toContainText("Ada's session stopped");
      await noNative(page);
      await page.screenshot({ path: `${RUN}thread-${theme}-phone.png` });
      await page.getByTestId("thread_note_btn").click();
      await expect(page.getByTestId("thread_note_na")).toContainText("Annotating needs the hub change");
      await page.screenshot({ path: `${RUN}thread-annotate-${theme}-phone.png` });
      // Revisión del hub sin su padre: el encargo a la derecha firmado «Review»; los hallazgos y el veredicto, a la izquierda.
      await go("/session/s-review", "thread_view");
      const brief = page.getByTestId("thread_message").filter({ hasText: "Revisa la tarjeta" });
      await expect(brief).toHaveAttribute("data-role", "user");
      await expect(brief).toContainText("Review");
      const finding = page.getByTestId("thread_message").filter({ hasText: "no tiene etiqueta" });
      await expect(finding).toHaveAttribute("data-role", "assistant");
      await expect(finding.getByTestId("verdict_card")).toContainText("FAIL");
      await page.screenshot({ path: `${RUN}thread-review-${theme}-phone.png` });
      // Lectura de una suelta de Claude Code.
      await go("/loose", "loose_list");
      await page.locator('[data-testid^="loose_session_row_0c1a"]').first().click();
      await expect(page.getByTestId("loose_detail")).toBeVisible();
      await expect(page.getByTestId("loose_message").first()).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("loose_continue_fork")).toBeVisible();
      await noNative(page);
      await page.screenshot({ path: `${RUN}loose-read-${theme}-phone.png` });
      // Nueva sesión: runtime, carpeta y primer mensaje sin controles nativos.
      await go("/loose/new", "loose_new_screen");
      await expect(page.getByTestId("loose_pick_runtime_claude")).toBeVisible();
      await noNative(page);
      await page.screenshot({ path: `${RUN}loose-new-${theme}-phone.png` });
      await page.getByTestId("loose_browse").click();
      await expect(page.getByTestId("loose_browse_list")).toBeVisible();
      await expect(page.getByTestId("loose_browse_row_coding")).toBeVisible();
      await page.getByTestId("loose_browse_row_coding").click();
      await expect(page.getByTestId("loose_browse_row_demo-app")).toBeVisible();
      await page.screenshot({ path: `${RUN}loose-new-browse-${theme}-phone.png` });
      await page.getByTestId("loose_browse_use").click();
      await expect(page.getByTestId("loose_browse_list")).toBeHidden();
      await expect(page.getByTestId("loose_folder_picked")).toContainText("/coding");
      // Filtro de runtime en la lista.
      await go("/loose", "loose_list");
      await page.getByTestId("loose_filter_opencode").click();
      await expect(page.getByTestId("loose_filter_opencode")).toHaveAttribute("aria-selected", "true");
      await expect(page.locator('[data-testid^="loose_session_row_0c1a"]')).toHaveCount(0);
      await page.screenshot({ path: `${RUN}sessions-opencode-${theme}-phone.png` });
      // Tus chats: Archived (parados hace más de 7 días) y el menú de environment.
      await go("/", "session_list");
      await expect(page.getByTestId("session_list_archived")).toContainText("Stopped · 1");
      await page.getByTestId("session_list_archived").click();
      await expect(page.getByTestId("session_row_s-old")).toBeVisible();
      await expect(page.getByTestId("session_filter_archived")).toHaveAttribute("aria-selected", "true");
      await noNative(page);
      await page.screenshot({ path: `${RUN}chats-archived-${theme}-phone.png` });
      await page.getByTestId("session_filter_active").click();
      await page.getByTestId("env_selector").getByRole("button").click();
      await expect(page.getByRole("option", { name: "demo-app" })).toBeVisible();
      await page.screenshot({ path: `${RUN}chats-env-menu-${theme}-phone.png` });
    });
  }
});
