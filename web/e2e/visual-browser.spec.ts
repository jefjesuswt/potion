// Pestaña Browser (tarjeta 41ef5f18, browser.md): en vivo en teléfono y tableta,
// claro y oscuro; los demás estados y el escritorio, aparte.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { ask, killChromium, openPage, routeBrowser, startSite, type BrowserNet, type Site } from "./visual/browser-seed.ts";
import { COMBOS, DEVICES, OUT_DIR, startComposeHub, type ComposeHub, type Device, type Theme } from "./visual/compose-hub.ts";
import { seedPanel } from "./visual/panel-seed.ts";

const RUN = new URL("../../.potion/runs/41ef5f18-4aa2-4913-b65a-a377141c4719/", import.meta.url).pathname;
let hub: ComposeHub;
let site: Site;
let project: string;
test.beforeAll(async () => {
  hub = await startComposeHub();
  project = seedPanel(hub.home);
  site = await startSite();
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(RUN, { recursive: true });
});
test.afterAll(() => {
  hub?.stop();
  site?.stop();
});

const shot = (page: Page, dir: string, name: string) => page.screenshot({ path: join(dir, `${name}.png`) });

async function open(page: Page, theme: Theme, size: { width: number; height: number }): Promise<BrowserNet> {
  const net = await routeBrowser(page);
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.goto(`${hub.httpUrl}/session/s-panel?token=${hub.token}&theme=${theme}`);
  await page.getByTestId("open_agent_btn").click();
  await page.getByTestId("panel_tab_browser").click();
  return net;
}

/** La página quieta («/still»), ya pintada al tamaño de la vista. */
async function live(page: Page): Promise<void> {
  await ask(hub, "browser.open", { projectDir: project, start: true });
  await ask(hub, "browser.navigate", { projectDir: project, url: `${site.url}/still` });
  await painted(page);
}
async function painted(page: Page): Promise<void> {
  const screen = page.getByTestId("browser_screen");
  await expect(screen).toHaveAttribute("aria-label", "Live page: To-do", { timeout: 20_000 });
  await expect.poll(() => screen.evaluate((c: HTMLCanvasElement) => c.width === c.clientWidth && c.getContext("2d")!.getImageData(5, 5, 1, 1).data[2]! > 130)).toBe(true);
}

for (const { theme, device } of COMBOS as Array<{ theme: Theme; device: Device }>) {
  test.describe(`${theme} ${device}`, () => {
    test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });
    test(`browser ${theme} ${device}`, async ({ page }) => {
      await open(page, theme, DEVICES[device]);
      await live(page);
      await shot(page, OUT_DIR, `panel-browser-${theme}-${device}`);
    });
  });
}

test.describe("extra states", () => {
  test.use({ deviceScaleFactor: 2, reducedMotion: "reduce" });
  for (const theme of ["light", "dark"] as const) {
    test(`closed, error, offline, desktop and viewer ${theme}`, async ({ page }) => {
      const net = await open(page, theme, DEVICES.phone);
      await live(page);
      await page.getByTestId("browser_url").fill("half typed");
      await page.getByTestId("browser_url").press("Enter");
      await expect(page.getByTestId("browser_error")).toBeVisible();
      await painted(page);
      await shot(page, RUN, `browser-bad-address-${theme}-phone`);
      net.down(true);
      await expect(page.getByTestId("browser_notice")).toBeVisible();
      await shot(page, RUN, `browser-offline-${theme}-phone`);
      net.down(false);
      await page.getByTestId("browser_retry").click();
      await expect(page.getByTestId("browser_notice")).toHaveCount(0);
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(page.getByTestId("agent_panel")).toBeVisible();
      await painted(page);
      await page.getByTestId("browser_screen").click({ position: { x: 100, y: 100 } });
      await expect.poll(() => site.last().clicks).toBe(1);
      await page.waitForTimeout(300);
      await shot(page, RUN, `browser-${theme}-desktop`);
      await page.setViewportSize({ width: DEVICES.phone.width, height: DEVICES.phone.height });
      killChromium(hub);
      await page.getByTestId("panel_tab_browser").click();
      await expect(page.getByTestId("browser_off")).toHaveText("Chromium exited.");
      await shot(page, RUN, `browser-exited-${theme}-phone`);
      await page.goto(`${hub.httpUrl}/gallery/view?project=${encodeURIComponent(project)}&name=demo&theme=${theme}`);
      await expect(page.getByTestId("artifact_open_in_browser")).toBeVisible();
      await expect(page.frameLocator('[data-testid="artifact_screen"]').getByText("Demo")).toBeVisible();
      await shot(page, RUN, `artifact-viewer-button-${theme}-phone`);
    });
  }

  test("never opened, and two page tabs", async ({ page }) => {
    const fresh = await startComposeHub();
    try {
      seedPanel(fresh.home);
      await page.setViewportSize({ width: DEVICES.phone.width, height: DEVICES.phone.height });
      await page.goto(`${fresh.httpUrl}/session/s-panel?token=${fresh.token}&theme=dark`);
      await page.getByTestId("open_agent_btn").click();
      await page.getByTestId("panel_tab_browser").click();
      await expect(page.getByTestId("browser_start")).toBeVisible();
      await shot(page, RUN, "browser-closed-dark-phone");
      await page.getByTestId("browser_start").click();
      const url = page.getByTestId("browser_url");
      await url.fill(`${site.url}/still`);
      await url.press("Enter");
      await painted(page);
      await openPage(fresh, `${site.url}/about`);
      await expect(page.getByTestId("browser_tabs").getByRole("tab")).toHaveCount(2);
      await expect(page.getByTestId("browser_screen")).toHaveAttribute("aria-label", "Live page: About");
      await page.waitForTimeout(500);
      await shot(page, RUN, "browser-tabs-dark-phone");
    } finally {
      fresh.stop();
    }
  });
});
