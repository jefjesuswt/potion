// Tarjeta ac320874: retoques del chat y archivadas como tarjetas, en teléfono
// claro y oscuro. Captura primero y comprueba después, para que la misma spec
// sobre la base deje las capturas «antes» (y falle) y aquí las «después».
// Capturas: POTION_SHOTS_DIR o, si no, OUT_DIR de compose-hub (docs/visual/web
// con POTION_VISUAL_UPDATE=1; .potion/runs/j1-visual para el gate).
import { expect, test, type Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DEVICES, OUT_DIR, startComposeHub, type ComposeHub, type Theme } from "./visual/compose-hub.ts";
import { seedChat } from "./visual/chat-seed.ts";

const OUT = process.env.POTION_SHOTS_DIR ?? OUT_DIR;
const ENV = "/home/user/coding/demo-app";
const q = (v: string) => `'${v.replace(/'/g, "''")}'`;

const ARCHIVED = [
  { id: "a1111111-0000-4000-8000-000000000001", title: "Card: «Message the worker» from the detail of a card in progress, with the steer box and the hub notice", from: "done", days: 1 },
  { id: "a2222222-0000-4000-8000-000000000002", title: "Board: archive finished cards (hub + protocol + Android + GPUI + web) with undo and the archived view", from: "done", days: 2 },
  { id: "a3333333-0000-4000-8000-000000000003", title: "Android: foreground service and local notifications (0052 · 2)", from: "done", days: 3 },
  { id: "a4444444-0000-4000-8000-000000000004", title: "GPUI: «Jump to latest» as a round button with arrow and spinner", from: "backlog", days: 4 },
  { id: "a5555555-0000-4000-8000-000000000005", title: "Broken «Agents» icon in the side menu", from: "done", days: 9 },
];

function seedExtra(home: string): void {
  const now = Date.now();
  const sql: string[] = [];
  // Sesión viva y larga: hay desborde y el agente trabaja (anillo del botón).
  sql.push(
    `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES ('s-long', 'kai', 'persona', 'claude', NULL, ${q(ENV)}, ${q(ENV)}, 'you', 'Long chat', 'running', NULL, NULL, 'haiku', 'medium', 'default', ${now - 600_000}, ${now}, 0);`,
  );
  for (let n = 0; n < 30; n++) {
    const ev = n % 2 === 0 ? { kind: "user_message", text: `Message ${n}`, mode: "steer" } : { kind: "text", messageId: `m${n}`, text: `Reply ${n}: a longer paragraph so the feed overflows on a phone and the jump button shows up when you scroll up.` };
    sql.push(`INSERT INTO events (session_id, ts, event) VALUES ('s-long', ${now - 300_000 + n * 1000}, ${q(JSON.stringify(ev))});`);
  }
  for (const a of ARCHIVED) {
    const at = now - a.days * 86_400_000;
    const card = {
      id: a.id, projectDir: ENV, environment: ENV, title: a.title, body: "", status: a.from,
      assignees: [], evidence: [], verdicts: [], comments: [], createdAt: at - 3_600_000, updatedAt: at,
      archivedAt: at, archivedFrom: a.from,
    };
    sql.push(`INSERT INTO cards (id, project_dir, status, data, updated_at) VALUES (${q(a.id)}, ${q(ENV)}, ${q(a.from)}, ${q(JSON.stringify(card))}, ${at});`);
  }
  const res = spawnSync("sqlite3", [join(home, "hub.sqlite"), sql.join("\n")], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`sqlite: ${res.stderr}`);
}

let hub: ComposeHub;
test.beforeAll(async () => {
  hub = await startComposeHub();
  seedChat(hub.home);
  seedExtra(hub.home);
});
test.afterAll(() => hub?.stop());

async function open(page: Page, path: string, theme: Theme, wait: string): Promise<void> {
  const d = DEVICES.phone;
  await page.setViewportSize({ width: d.width, height: d.height });
  const sep = path.includes("?") ? "&" : "?";
  await page.goto(`${hub.httpUrl}${path}${sep}token=${hub.token}&theme=${theme}`);
  await expect(page.getByTestId(wait).first()).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready);
}
async function snap(page: Page, name: string, theme: Theme): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, `${name}-${theme}-phone.png`) });
}

for (const theme of ["light", "dark"] as const) {
  test.describe(`retouches ${theme}`, () => {
    test.use({ deviceScaleFactor: DEVICES.phone.scale, reducedMotion: "reduce" });

    test(`1 jump to latest: arrow only, ring around the button (${theme})`, async ({ page }) => {
      await open(page, "/session/s-long", theme, "chat_feed");
      await expect(page.getByTestId("chat_feed")).toContainText("Reply 29");
      await page.evaluate(() => document.querySelector('[data-testid="chat_feed"]')?.scrollTo({ top: 0 }));
      const btn = page.getByTestId("jump_to_latest");
      await expect(btn).toBeVisible();
      await snap(page, "chat-jump", theme);
      const b = (await btn.boundingBox())!;
      expect(Math.round(b.width)).toBe(40);
      const ring = (await btn.getByTestId("jump_to_latest_spinner").boundingBox())!;
      // El anillo rodea el botón (centrado y casi de su tamaño), no va al lado de la flecha.
      expect(Math.abs(ring.x + ring.width / 2 - (b.x + b.width / 2))).toBeLessThan(1);
      expect(Math.abs(ring.y + ring.height / 2 - (b.y + b.height / 2))).toBeLessThan(1);
      expect(ring.width).toBeGreaterThan(34);
      await expect(btn.locator("svg")).toHaveCount(1);
    });

    test(`2 composer focus: no native rectangle (${theme})`, async ({ page }) => {
      await open(page, "/session/s-commits", theme, "composer_text");
      await page.getByTestId("composer_text").focus();
      await page.keyboard.type("Hi");
      await snap(page, "chat-composer-focus", theme);
      const outline = await page.getByTestId("composer_text").evaluate((el) => getComputedStyle(el).outlineStyle);
      expect(outline).toBe("none");
    });

    test(`3 one question in singular (${theme})`, async ({ page }) => {
      await open(page, "/session/s-verify", theme, "questions_card_qs-1");
      const card = page.getByTestId("questions_card_qs-1");
      await card.scrollIntoViewIfNeeded();
      await snap(page, "chat-questions", theme);
      await expect(card).toContainText("1 question");
      await expect(card).not.toContainText("1 questions");
    });

    test(`4 archived as cards (${theme})`, async ({ page }) => {
      await open(page, "/board", theme, "board_tab_archived");
      await page.getByTestId("board_tab_archived").click();
      const first = page.getByTestId(`archived_card_${ARCHIVED[0]!.id.slice(0, 8)}`);
      await expect(first).toBeVisible({ timeout: 15_000 });
      await snap(page, "board-archived", theme);
      for (const a of ARCHIVED) {
        const li = page.getByTestId(`archived_card_${a.id.slice(0, 8)}`);
        // Nada se sale por el borde y es una tarjeta (fondo propio), no una fila de texto.
        const m = await li.evaluate((el) => {
          const tile = el.firstElementChild as HTMLElement;
          const r = tile.getBoundingClientRect();
          return { right: r.right, vw: window.innerWidth, overflow: tile.scrollWidth - tile.clientWidth, bg: getComputedStyle(tile).backgroundColor };
        });
        expect(m.right).toBeLessThanOrEqual(m.vw);
        expect(m.overflow).toBeLessThanOrEqual(0);
        expect(m.bg).not.toBe("rgba(0, 0, 0, 0)");
        await expect(page.getByTestId(`archived_date_${a.id.slice(0, 8)}`)).toContainText("Archived");
      }
      // Título en 2 líneas como máximo.
      const title = first.locator(".board-archived__title");
      const lines = await title.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
      expect(lines).toBeLessThanOrEqual(2);
      await expect(page.getByTestId(`archived_discarded_${ARCHIVED[3]!.id.slice(0, 8)}`)).toContainText("Discarded");
    });
  });
}
