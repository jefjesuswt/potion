// Panel del agente (tarjeta 1e37b64d, panel-agente.md): hoja en teléfono y
// tableta, en claro y oscuro, y columna derecha en escritorio. Compose no tiene
// capturas del panel: van sin pareja (docs/visual/comparacion.md).
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { COMBOS, DEVICES, OUT_DIR, startComposeHub, type ComposeHub, type Device, type Theme } from "./visual/compose-hub.ts";
import { mockLive, seedPanel } from "./visual/panel-seed.ts";

const RUN = new URL("../../.potion/runs/1e37b64d-ccfa-4809-9d5f-49c7f57715d1/", import.meta.url).pathname;
let hub: ComposeHub;
test.beforeAll(async () => {
  hub = await startComposeHub();
  seedPanel(hub.home);
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(RUN, { recursive: true });
});
test.afterAll(() => hub?.stop());

async function open(page: Page, theme: Theme, size: { width: number; height: number }, id = "s-panel"): Promise<void> {
  await mockLive(page);
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.goto(`${hub.httpUrl}/session/${id}?token=${hub.token}&theme=${theme}`);
  await expect(page.getByTestId("env_branch").or(page.getByTestId("env_folder")).first()).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready);
}

const shot = (page: Page, dir: string, name: string) => page.screenshot({ path: join(dir, `${name}.png`) });

for (const { theme, device } of COMBOS as Array<{ theme: Theme; device: Device }>) {
  test.describe(`${theme} ${device}`, () => {
    test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });
    test(`agent panel ${theme} ${device}`, async ({ page }) => {
      const tag = `${theme}-${device}`;
      await open(page, theme, DEVICES[device]);
      await expect(page.getByTestId("agent_notice_row")).toBeVisible();
      await shot(page, OUT_DIR, `chat-no-strip-${tag}`);
      await page.getByTestId("open_agent_btn").click();
      await expect(page.getByTestId("agent_plan_row")).toBeVisible();
      await expect(page.getByTestId("agent_commands_row")).toContainText("1 running");
      await shot(page, OUT_DIR, `panel-agent-${tag}`);
      await page.locator(".panel-body").evaluate((e) => e.scrollTo(0, e.scrollHeight));
      await shot(page, RUN, `panel-agent-end-${tag}`);
      await page.getByTestId("agent_plan_row").click();
      await expect(page.getByTestId("plan_reader")).toContainText("Out of scope");
      await shot(page, RUN, `panel-plan-${tag}`);
      await page.getByTestId("panel_tab_changes").click();
      await page.getByTestId("change_row").filter({ hasText: "README.md" }).click();
      await expect(page.getByTestId("file_diff")).toBeVisible();
      await shot(page, OUT_DIR, `panel-changes-${tag}`);
    });
  });
}

test.describe("extra states", () => {
  test.use({ deviceScaleFactor: 2, reducedMotion: "reduce" });
  for (const theme of ["light", "dark"] as const) {
    test(`desktop column and empty session ${theme}`, async ({ page }) => {
      await open(page, theme, { width: 1440, height: 900 });
      await page.getByTestId("open_agent_btn").click();
      await expect(page.getByTestId("agent_plan_row")).toBeVisible();
      await shot(page, RUN, `panel-agent-${theme}-desktop`);
      await page.getByTestId("panel_tab_changes").click();
      await page.getByTestId("change_row").filter({ hasText: "README.md" }).click();
      await expect(page.getByTestId("file_diff")).toBeVisible();
      await shot(page, RUN, `panel-changes-${theme}-desktop`);
      await open(page, theme, DEVICES.phone, "s-panel-empty");
      await page.getByTestId("open_agent_btn").click();
      await expect(page.getByTestId("agent_changes_row")).toContainText("Not a git repository");
      await shot(page, RUN, `panel-empty-${theme}-phone`);
    });
  }
});
