// Tarea a1321e77: clarify por pasos en el chat (clarify.md, estados 14–18).
// Un set de 5 preguntas abiertas (+1 decidida) en una sesión del hub de prueba;
// se recorre en teléfono claro y oscuro: «1 of 5», Next, Skip, Back conserva
// lo elegido, resumen con Edit y un solo `questions.answer`. El envío se
// intercepta en el WebSocket (sin agente vivo no hay a quién entregarlo).
// Capturas y vídeo: POTION_SHOTS_DIR o .potion/runs/a1321e77…/.
import { expect, test, type Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEVICES, startComposeHub, type ComposeHub, type Theme } from "./visual/compose-hub.ts";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.POTION_SHOTS_DIR ?? resolve(WEB_DIR, "../.potion/runs/a1321e77-6d70-4e30-b638-8ffcc0b70b27");
const ENV = "/home/user/coding/demo-app";
const SET = "qs-steps";
const q = (v: string) => `'${v.replace(/'/g, "''")}'`;

const QUESTIONS = [
  { id: "Q1", group: "A. Scope", key: true, title: "Which notifications ship first?", context: "Only permissions notify today.", options: [
    { id: "a", text: "Everything waiting on you", detail: "Permissions, questions and tasks in review.", recommended: true },
    { id: "b", text: "Permissions only" },
  ] },
  { id: "Q2", group: "A. Scope", title: "Which platforms?", multiple: true, options: [
    { id: "a", text: "Android", recommended: true },
    { id: "b", text: "Web" },
  ] },
  { id: "Q3", group: "B. Details", title: "Quiet hours?", options: [
    { id: "a", text: "Respect the system's Do Not Disturb", recommended: true },
    { id: "b", text: "Our own schedule" },
  ] },
  { id: "Q4", group: "B. Details", key: true, title: "Anything else we should know?", options: [] },
  { id: "Q5", group: "B. Details", title: "Group several questions into one notification?", options: [
    { id: "a", text: "Yes", recommended: true },
    { id: "b", text: "No" },
  ] },
  { id: "Q6", group: "C. Already decided", title: "Push service?", options: [], decided: "Decided on 2026-12-01: the app's own foreground service (0052)." },
];

function seed(home: string): void {
  const now = Date.now();
  const set = {
    id: SET, sessionId: "s-steps", personaId: "kai", source: "clarify", title: "Clarify: notifications",
    subtitle: "One question at a time. Skip what you don't care about.",
    questions: QUESTIONS, status: "pending", answers: null, createdAt: now - 50_000, resolvedAt: null,
  };
  const sql = [
    `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES ('s-steps', 'kai', 'persona', 'claude', NULL, ${q(ENV)}, ${q(ENV)}, 'you', 'Notifications', 'waiting_permission', NULL, NULL, 'haiku', 'medium', 'default', ${now - 120_000}, ${now}, 0);`,
    `INSERT INTO events (session_id, ts, event) VALUES ('s-steps', ${now - 100_000}, ${q(JSON.stringify({ kind: "user_message", text: "Let's plan push notifications.", mode: "steer" }))});`,
    `INSERT INTO question_sets (id, session_id, source, status, data, created_at) VALUES (${q(SET)}, 's-steps', 'clarify', 'pending', ${q(JSON.stringify(set))}, ${set.createdAt});`,
  ];
  const res = spawnSync("sqlite3", [join(home, "hub.sqlite"), sql.join("\n")], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`sqlite: ${res.stderr}`);
}

let hub: ComposeHub;
test.beforeAll(async () => {
  hub = await startComposeHub();
  seed(hub.home);
});
test.afterAll(() => hub?.stop());

/** Se queda con el `questions.answer` y no lo reenvía al hub. */
async function captureAnswer(page: Page): Promise<() => unknown> {
  let sent: unknown = null;
  await page.routeWebSocket(/\/ws/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => {
      const text = String(m);
      if (text.includes('"questions.answer"')) {
        sent = JSON.parse(text);
        return;
      }
      server.send(m);
    });
  });
  return () => sent;
}

test.use({
  deviceScaleFactor: DEVICES.phone.scale,
  viewport: { width: DEVICES.phone.width, height: DEVICES.phone.height },
  reducedMotion: "reduce",
  video: { mode: "on", size: { width: DEVICES.phone.width, height: DEVICES.phone.height } },
});

const id = (s: string) => `${s}_${SET}`;

for (const theme of ["light", "dark"] as const satisfies Theme[]) {
  test.describe(`clarify steps ${theme}`, () => {
    test(`one at a time, skip, back keeps choices, review and send (${theme})`, async ({ page }) => {
      mkdirSync(OUT, { recursive: true });
      const shot = async (name: string) => {
        await page.getByTestId(`questions_card_${SET}`).scrollIntoViewIfNeeded();
        await page.screenshot({ path: join(OUT, `${name}-${theme}-phone.png`) });
      };
      const answer = await captureAnswer(page);
      await page.goto(`${hub.httpUrl}/session/s-steps?token=${hub.token}&theme=${theme}`);
      const card = page.getByTestId(`questions_card_${SET}`);
      await expect(card).toBeVisible({ timeout: 15_000 });
      await page.evaluate(() => document.fonts.ready);
      const step = page.getByTestId(id("questions_step"));

      // 14: una sola pregunta, «1 of 5», clave sin Skip, sin Back.
      await expect(step).toHaveText("1 of 5");
      await expect(card).toContainText("A. SCOPE");
      await expect(card).toContainText("★ Which notifications ship first?");
      await expect(page.getByTestId(`q_${SET}_Q2_a`)).toHaveCount(0);
      await expect(page.getByTestId(id("questions_skip"))).toHaveCount(0);
      await expect(page.getByTestId(id("questions_prev"))).toHaveCount(0);
      await expect(page.getByTestId(id("questions_submit"))).toHaveCount(0);
      await shot("clarify-step-1");
      await page.getByTestId(`q_${SET}_Q1_b`).click();
      await page.getByTestId(id("questions_next")).click();

      // 15: Q2 (múltiple) se puede saltar.
      await expect(step).toHaveText("2 of 5");
      await page.getByTestId(`q_${SET}_Q2_b`).click();
      await page.getByTestId(id("questions_next")).click();
      await expect(step).toHaveText("3 of 5");
      await expect(card).toContainText("B. DETAILS");
      await shot("clarify-step-3");
      await page.getByTestId(id("questions_skip")).click();

      // 16: Back conserva lo elegido (Q2: Android + Web; Q1: Permissions only).
      await expect(step).toHaveText("4 of 5");
      // Clave (★) abierta sin respuesta: ni Skip ni Next (review gum).
      await expect(page.getByTestId(id("questions_skip"))).toHaveCount(0);
      await expect(page.getByTestId(id("questions_next"))).toBeDisabled();
      await expect(page.getByTestId(id("questions_required"))).toBeVisible();
      await page.screenshot({ path: join(OUT, `clarify-key-required-${theme}-phone.png`) });
      await page.getByTestId(`q_note_${SET}_Q4`).fill("Mute agents I'm not watching");
      await expect(page.getByTestId(id("questions_next"))).toBeEnabled();
      await expect(page.getByTestId(id("questions_required"))).toHaveCount(0);
      await page.getByTestId(id("questions_prev")).click();
      await expect(step).toHaveText("3 of 5");
      await expect(card).toContainText("Skipped");
      await page.getByTestId(id("questions_prev")).click();
      await expect(page.getByTestId(`q_${SET}_Q2_a`).locator("input")).toBeChecked();
      await expect(page.getByTestId(`q_${SET}_Q2_b`).locator("input")).toBeChecked();
      await page.getByTestId(id("questions_prev")).click();
      await expect(page.getByTestId(`q_${SET}_Q1_b`).locator("input")).toBeChecked();
      for (let n = 0; n < 3; n++) await page.getByTestId(id("questions_next")).click();
      await expect(page.getByTestId(`q_note_${SET}_Q4`)).toHaveValue("Mute agents I'm not watching");
      await page.getByTestId(id("questions_next")).click();
      await expect(step).toHaveText("5 of 5");
      await expect(page.getByTestId(id("questions_next"))).toHaveText("Review");
      await page.getByTestId(id("questions_next")).click();

      // 17: resumen con lo elegido, la saltada, la decidida y Edit.
      const summary = page.getByTestId(id("questions_summary"));
      await expect(step).toHaveText("Review your answers");
      await expect(summary).toContainText("→ Permissions only");
      await expect(summary).toContainText("→ Android + Web");
      await expect(page.getByTestId(`q_skipped_${SET}_Q3`)).toBeVisible();
      await expect(summary).toContainText("You skipped this one");
      await expect(summary).toContainText("Mute agents I'm not watching");
      await expect(summary).toContainText("Decided on 2026-12-01");
      await expect(summary).toContainText("C. ALREADY DECIDED");
      await shot("clarify-summary");
      // Edit lleva a su paso; elegir de nuevo deshace el Skip.
      await page.getByTestId(`q_edit_${SET}_Q3`).click();
      await expect(step).toHaveText("3 of 5");
      await page.getByTestId(`q_${SET}_Q3_b`).click();
      await expect(page.getByTestId(id("questions_next"))).toHaveText("Back to review");
      await page.getByTestId(id("questions_next")).click();
      await expect(summary).toContainText("→ Our own schedule");
      await page.getByTestId(`q_edit_${SET}_Q5`).click();
      await page.getByTestId(id("questions_skip")).click();
      await expect(page.getByTestId(`q_skipped_${SET}_Q5`)).toBeVisible();

      await page.getByTestId(id("questions_submit")).scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(OUT, `clarify-summary-send-${theme}-phone.png`) });
      // 18: un solo questions.answer, sin las saltadas ni la decidida.
      await page.getByTestId(id("questions_submit")).click();
      await expect.poll(answer).not.toBeNull();
      expect((answer() as { payload: unknown }).payload).toEqual({
        setId: SET,
        answers: {
          Q1: { options: ["b"], note: "" },
          Q2: { options: ["a", "b"], note: "" },
          Q3: { options: ["b"], note: "" },
          Q4: { options: [], note: "Mute agents I'm not watching" },
        },
      });
      const video = page.video();
      await page.close();
      if (video) copyFileSync(await video.path(), join(OUT, `clarify-steps-${theme}-phone.webm`));
    });
  });
}
