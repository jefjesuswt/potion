// Pestaña Environment (tarjeta a2e02b23): teléfono y tableta, claro y oscuro, y
// los demás estados aparte. Sin captura de Compose (docs/visual/comparacion.md).
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { COMBOS, DEVICES, OUT_DIR, startComposeHub, type ComposeHub, type Theme } from "./visual/compose-hub.ts";
import { routeAnswers, seedEnvironment } from "./visual/environment-seed.ts";

const RUN = new URL("../../.potion/runs/a2e02b23-740f-43c7-b3be-c99f30feb11e/", import.meta.url).pathname;
let hub: ComposeHub;
test.beforeAll(async () => {
  hub = await startComposeHub();
  seedEnvironment(hub.home);
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(RUN, { recursive: true });
});
test.afterAll(() => hub?.stop());

const shot = (page: Page, dir: string, name: string) => page.screenshot({ path: join(dir, `${name}.png`) });

async function open(page: Page, theme: Theme, size: { width: number; height: number }, id = "s-panel"): Promise<void> {
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.goto(`${hub.httpUrl}/session/${id}?token=${hub.token}&theme=${theme}`);
  await page.getByTestId("open_agent_btn").click({ timeout: 15_000 });
  await page.getByTestId("panel_tab_environment").click();
  await page.evaluate(() => document.fonts.ready);
}

for (const { theme, device } of COMBOS) {
  test.describe(`${theme} ${device}`, () => {
    test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });
    test(`environment ${theme} ${device}`, async ({ page }) => {
      await open(page, theme, DEVICES[device]);
      await expect(page.getByTestId("harden_repo")).toBeVisible();
      await expect(page.getByTestId("memory_note")).toHaveCount(2);
      await shot(page, OUT_DIR, `panel-environment-${theme}-${device}`);
      await page.locator(".panel-body").evaluate((e) => e.scrollTo(0, e.scrollHeight));
      await shot(page, RUN, `environment-end-${theme}-${device}`);
    });
  });
}

test.describe("extra states", () => {
  test.use({ deviceScaleFactor: 2, reducedMotion: "reduce" });
  for (const theme of ["light", "dark"] as const) {
    test(`checking, error, harden, complete, 360 px and desktop ${theme}`, async ({ page }) => {
      const rules = await routeAnswers(page);
      rules.set("fs.health", "hold").set("persona.memory", "hold");
      await open(page, theme, DEVICES.phone);
      await expect(page.getByTestId("environment_tab")).toContainText("Checking…");
      await shot(page, RUN, `environment-checking-${theme}-phone`);
      rules.set("fs.health", "fail").set("persona.memory", "fail");
      await open(page, theme, DEVICES.phone);
      await expect(page.getByTestId("health_retry")).toBeVisible();
      await shot(page, RUN, `environment-error-${theme}-phone`);
      rules.clear();
      await open(page, theme, DEVICES.phone, "s-env-full");
      await expect(page.getByTestId("environment_tab")).toContainText("5/5");
      await shot(page, RUN, `environment-complete-${theme}-phone`);
      await open(page, theme, { width: 360, height: 740 });
      await expect(page.getByTestId("harden_repo")).toBeVisible();
      await shot(page, RUN, `environment-${theme}-360`);
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(page.getByTestId("agent_panel")).toBeVisible();
      await page.getByTestId("harden_repo").click();
      await expect(page.getByTestId("harden_notice")).toBeVisible();
      await shot(page, RUN, `environment-harden-${theme}-desktop`);
    });
  }
});
