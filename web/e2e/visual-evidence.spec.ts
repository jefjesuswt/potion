// Visor de evidencia (tarjeta f5ec9002): teléfono y tableta, claro y oscuro, y
// los demás estados aparte. Sin captura de Compose (docs/visual/comparacion.md).
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { COMBOS, DEVICES, OUT_DIR, startComposeHub, type ComposeHub, type Theme } from "./visual/compose-hub.ts";
import { routeAnswers } from "./visual/environment-seed.ts";
import { EVIDENCE_CARD, seedEvidence } from "./visual/evidence-seed.ts";

const RUN = new URL("../../.potion/runs/f5ec9002-037b-4730-9880-974413529d4e/", import.meta.url).pathname;
let hub: ComposeHub;
test.beforeAll(async () => {
  hub = await startComposeHub();
  seedEvidence(hub.home);
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(RUN, { recursive: true });
});
test.afterAll(() => hub?.stop());

const shot = (page: Page, dir: string, name: string) => page.screenshot({ path: join(dir, `${name}.png`) });

async function openCard(page: Page, theme: Theme, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.goto(`${hub.httpUrl}/card/${EVIDENCE_CARD}?token=${hub.token}&theme=${theme}`);
  await expect(page.getByTestId("ev_file_row")).toHaveCount(6);
  await page.evaluate(() => document.fonts.ready);
}
/** Cierra lo que haya, abre el archivo y espera a `ready`. */
async function open(page: Page, name: string, ready: string): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("evidence_viewer")).toHaveCount(0);
  await page.getByTestId("ev_file_row").filter({ hasText: name }).click();
  await expect(page.getByTestId(ready)).toBeVisible();
}

for (const { theme, device } of COMBOS) {
  test.describe(`${theme} ${device}`, () => {
    test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });
    test(`evidence ${theme} ${device}`, async ({ page }) => {
      const rules = await routeAnswers(page);
      await openCard(page, theme, DEVICES[device]);
      await open(page, "home-dark-phone.png", "evidence_image");
      await shot(page, OUT_DIR, `evidence-image-${theme}-${device}`);
      await page.getByTestId("evidence_zoom").click();
      await shot(page, RUN, `evidence-zoom-${theme}-${device}`);
      await open(page, "gates-passed.log", "evidence_text_scroll");
      await shot(page, OUT_DIR, `evidence-log-${theme}-${device}`);
      await open(page, "full-output.log", "evidence_truncated");
      await shot(page, RUN, `evidence-truncated-${theme}-${device}`);
      await open(page, "login-flow.webm", "evidence_video");
      await page.getByTestId("evidence_video").evaluate((v: HTMLVideoElement) => new Promise((ok) => ((v.onseeked = ok), (v.currentTime = 1))));
      await shot(page, OUT_DIR, `evidence-video-${theme}-${device}`);
      await open(page, "playwright-trace.zip", "evidence_download");
      await shot(page, OUT_DIR, `evidence-other-${theme}-${device}`);
      await open(page, "gates-failed.log", "evidence_retry");
      await shot(page, OUT_DIR, `evidence-error-${theme}-${device}`);
      rules.set("evidence.link", "hold");
      await open(page, "gates-passed.log", "evidence_loading");
      await shot(page, RUN, `evidence-loading-${theme}-${device}`);
    });
  });
}

test.describe("desktop and 360 px", () => {
  test.use({ deviceScaleFactor: 1, reducedMotion: "reduce" });
  for (const theme of ["light", "dark"] as const) {
    test(`evidence ${theme}`, async ({ page }) => {
      await openCard(page, theme, { width: 1440, height: 900 });
      await open(page, "home-dark-phone.png", "evidence_image");
      await shot(page, RUN, `evidence-image-${theme}-desktop`);
      await open(page, "gates-passed.log", "evidence_text_scroll");
      await shot(page, RUN, `evidence-log-${theme}-desktop`);
      await openCard(page, theme, { width: 360, height: 740 });
      await open(page, "gates-failed.log", "evidence_retry");
      await shot(page, RUN, `evidence-error-${theme}-360`);
    });
  }
});
