// J1 (tarjeta 8a618ca3): portada y shell contra docs/visual/compose/home-*.png,
// teléfono 412×915 y tableta 800×1280, claro y oscuro, mismos datos que Compose.
import { expect, test } from "@playwright/test";
import { COMBOS, DEVICES, shoot, startComposeHub, type ComposeHub } from "./visual/compose-hub.ts";

let hub: ComposeHub;
test.beforeAll(async () => {
  hub = await startComposeHub();
});
test.afterAll(() => hub?.stop());

for (const { device, theme } of COMBOS) {
  test.describe(`${device} ${theme}`, () => {
    test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });
    test(`home-${theme}-${device}`, async ({ page }) => {
      await shoot(page, hub, "/", "home", theme, device, "session_row_s-demo");
      // Portada como Compose: sin barra lateral ni enlaces, personas con su
      // mascota, permiso pendiente y botón del tablero.
      await expect(page.getByTestId("sidebar")).toBeHidden();
      await expect(page.getByTestId("persona_row-3")).toContainText("Rex");
      await expect(page.getByTestId("home_permissions")).toContainText("1 waiting");
      await expect(page.getByTestId("session_row_s-verify")).toContainText("Vera · Waiting for permission");
      await expect(page.getByTestId("agent_sessions")).toContainText("0 running");
      await expect(page.getByTestId("board_fab")).toBeVisible();
      await expect(page.locator("select")).toHaveCount(0);
    });
  });
}

// Shell fuera de la portada (evidencia extra, sin pareja Compose: va a la
// carpeta de la tarjeta): pantalla empujada con atrás en el móvil, menú de
// environment propio y barra lateral desde 840 px.
const RUN = new URL("../../.potion/runs/8a618ca3-b7a4-4777-b7ec-ae6757fe3f7c/", import.meta.url).pathname;
test.describe("shell", () => {
  test.use({ deviceScaleFactor: 2, reducedMotion: "reduce" });
  test("phone: pushed screens with back, env menu, wide sidebar", async ({ page }) => {
    const q = (theme: string) => `token=${hub.token}&theme=${theme}`;
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(`${hub.httpUrl}/?${q("light")}`);
    await page.getByTestId("env_selector").getByRole("button").click();
    await expect(page.getByRole("option", { name: "demo-app" })).toBeVisible();
    await page.screenshot({ path: `${RUN}shell-env-menu-light-phone.png` });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await page.getByTestId("board_fab").click();
    await expect(page.getByTestId("board")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("screen_back")).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: `${RUN}shell-board-light-phone.png` });
    await page.getByTestId("screen_back").click();
    await expect(page.getByTestId("session_list")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("home_settings").click();
    await expect(page.getByTestId("settings_index")).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: `${RUN}shell-settings-light-phone.png` });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${hub.httpUrl}/?${q("dark")}`);
    await expect(page.getByTestId("sidebar")).toBeVisible();
    await expect(page.getByTestId("sidebar_chat_s-commits")).toBeVisible();
    await page.screenshot({ path: `${RUN}shell-wide-dark-desktop.png` });
    await page.getByTestId("nav_board").click();
    await expect(page.getByTestId("board")).toBeVisible();
    await expect(page.getByTestId("screen_back")).toBeHidden();
    await page.screenshot({ path: `${RUN}shell-wide-board-dark-desktop.png` });
  });
});
