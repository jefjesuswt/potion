// Tarjeta eecd677d: sesión nueva con una persona como NewChatScreen de Compose.
// Parejas en docs/visual/web/new-chat[-empty|-starting]-<tema>-<tamaño>.png
// (teléfono 412×915 y tableta 800×1280, claro y oscuro) frente a
// docs/visual/compose/new-chat*.png (NewChatShotsTest, mismos datos). El resto de
// estados (explorador, error, escritorio) va a la carpeta de la tarjeta.
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { COMBOS, DEVICES, OUT_DIR, shoot, startComposeHub, type ComposeHub, type Device, type Theme } from "./visual/compose-hub.ts";

const RUN = new URL("../../.potion/runs/eecd677d-f02d-4978-91f0-98e3f3f0a7d2/", import.meta.url).pathname;
const PATH = "/session/new?persona=ada";

let hub: ComposeHub;
let empty: ComposeHub;
test.beforeAll(async () => {
  [hub, empty] = await Promise.all([startComposeHub(), startComposeHub({ sessions: false })]);
  // Dos carpetas recientes más (las de NewChatShotsTest): demo-app, potion y kitto.
  const now = Date.now();
  const sql = [
    ["s-potion", "/home/user/coding/potion", now - 60 * 60_000],
    ["s-kitto", "/home/user/coding/kitto", now - 2 * 60 * 60_000],
  ].map(
    ([id, dir, at]) =>
      `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES ('${id}', 'ada', 'persona', 'claude', NULL, '${dir}', '${dir}', 'you', 'Old', 'stopped', NULL, NULL, 'haiku', NULL, 'default', ${at}, ${at}, 0);`,
  );
  const res = spawnSync("sqlite3", [join(hub.home, "hub.sqlite"), sql.join("\n")], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`sqlite: ${res.stderr}`);
});
test.afterAll(() => {
  hub?.stop();
  empty?.stop();
});

/** `session.start` no llega al hub (se queda «arrancando») o vuelve con error. */
async function holdStart(page: Page, reply: "hang" | "error"): Promise<void> {
  await page.routeWebSocket(/\/ws/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => {
      const text = String(m);
      if (text.includes('"session.start"')) {
        if (reply === "error") {
          const id = (JSON.parse(text) as { id: string }).id;
          ws.send(JSON.stringify({ type: "error", ts: Date.now(), payload: { replyTo: id, code: "busy", message: "Ada already has a turn starting. Try again in a moment." } }));
        }
        return;
      }
      server.send(m);
    });
  });
}

async function send(page: Page, text: string): Promise<void> {
  await page.getByTestId("composer_text").fill(text);
  await page.getByTestId("composer_send").click();
}

for (const { device, theme } of COMBOS) {
  test.describe(`${device} ${theme}`, () => {
    test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });

    test(`new-chat-${theme}-${device}`, async ({ page }) => {
      await shoot(page, hub, PATH, "new-chat", theme, device, "new_chat_folder");
      await expect(page.getByTestId("new_chat_folder")).toHaveCount(3);
      await expect(page.getByTestId("new_chat_folder").first()).toContainText("demo-app");
      await expect(page.getByTestId("new_chat_folder").first()).toContainText("/home/user/coding/demo-app");
      await expect(page.getByTestId("new_chat_folder").first()).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("new_chat_lead")).toHaveText("Ada · Coordinator. Same memory as always, fresh context.");
    });

    test(`new-chat-empty-${theme}-${device}`, async ({ page }) => {
      await shoot(page, empty, PATH, "new-chat-empty", theme, device, "new_chat_no_env");
      await expect(page.getByTestId("new_chat_folder")).toHaveCount(0);
      await expect(page.getByTestId("new_chat_no_env")).toHaveAttribute("aria-selected", "true");
    });

    test(`new-chat-starting-${theme}-${device}`, async ({ page }) => {
      await holdStart(page, "hang");
      await open(page, hub, theme, device);
      await send(page, "Plan the login screen");
      await expect(page.getByTestId("new_chat_starting")).toHaveText("Starting Ada's session…");
      await expect(page.getByTestId("composer_text")).toBeDisabled();
      await expect(page.getByTestId("new_chat_no_env")).toBeDisabled();
      mkdirSync(OUT_DIR, { recursive: true });
      await page.screenshot({ path: join(OUT_DIR, `new-chat-starting-${theme}-${device}.png`) });
    });
  });
}

async function open(page: Page, h: ComposeHub, theme: Theme, device: Device | { width: number; height: number }): Promise<void> {
  const d = typeof device === "string" ? DEVICES[device] : device;
  await page.setViewportSize({ width: d.width, height: d.height });
  await page.goto(`${h.httpUrl}${PATH}&token=${h.token}&theme=${theme}`);
  await expect(page.getByTestId("new_chat_folder").first()).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready);
}

const snap = async (page: Page, name: string) => {
  mkdirSync(RUN, { recursive: true });
  await page.screenshot({ path: join(RUN, `${name}.png`) });
};

test.describe("new chat states", () => {
  test.use({ deviceScaleFactor: 2, reducedMotion: "reduce" });

  for (const theme of ["light", "dark"] as const) {
    test(`folder browser ${theme}`, async ({ page }) => {
      await open(page, hub, theme, "phone");
      await page.getByTestId("new_chat_browse_folder").click();
      // demo-app no existe en esta máquina: abre en el home; la raíz es igual en todas.
      await page.getByTestId("crumb:/").click();
      await expect(page.getByTestId("crumb:/")).toHaveClass(/--current/);
      await expect(page.getByTestId("new_chat_browse_entry").filter({ hasText: "usr" })).toBeVisible();
      await expect(page.getByTestId("new_chat_browse_use")).toBeEnabled();
      await snap(page, `browse-${theme}-phone`);
    });
  }

  test("error with retry", async ({ page }) => {
    await holdStart(page, "error");
    await open(page, hub, "dark", "phone");
    await send(page, "Plan the login screen");
    await expect(page.getByTestId("new_chat_error")).toContainText("Couldn't start the session");
    await expect(page.getByTestId("new_chat_error")).toContainText("already has a turn starting");
    await expect(page.getByTestId("composer_text")).toBeEnabled();
    await snap(page, "error-dark-phone");
  });

  test("desktop with the sidebar", async ({ page }) => {
    await open(page, hub, "dark", { width: 1280, height: 900 });
    await expect(page.getByTestId("screen_back")).toBeHidden();
    await snap(page, "new-chat-dark-desktop");
  });
});
