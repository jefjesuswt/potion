// J2 (tarjeta cc3fc67a): tablero y detalle de tarjeta contra
// docs/visual/compose/board-*.png y card-detail-*.png, teléfono 412×915 y
// tableta 800×1280, claro y oscuro, mismos datos que Compose. Las capturas del
// repo solo se reescriben con POTION_VISUAL_UPDATE=1 (ver compose-hub.ts).
import { expect, test } from "@playwright/test";
import { COMBOS, DEVICES, shoot, startComposeHub, type ComposeHub } from "./visual/compose-hub.ts";
import { DRAWER_ID, seedBoard } from "./visual/compose-board.ts";

let hub: ComposeHub;
test.beforeAll(async () => {
  hub = await startComposeHub();
  seedBoard(hub.home);
});
test.afterAll(() => hub?.stop());

const short = DRAWER_ID.slice(0, 8);

for (const { device, theme } of COMBOS) {
  test.describe(`${device} ${theme}`, () => {
    test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });
    test(`board-${theme}-${device}`, async ({ page }) => {
      await shoot(page, hub, "/board", "board", theme, device, `card_tile_${short}`);
      // Vista viva: las cuatro en curso, con tira, feature, mascotas y línea del loop.
      await expect(page.getByTestId("board_tab_live")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("board_status_all")).toHaveText("All 4");
      await expect(page.getByTestId("board_status_in_progress")).toHaveText("In progress 4");
      const tile = page.getByTestId(`card_tile_${short}`);
      await expect(tile.getByTestId("card_status")).toHaveText("In progress");
      await expect(tile.getByTestId("card_feature")).toHaveText("drawer");
      await expect(tile.getByTestId("pipeline_step_review")).toHaveAttribute("data-state", "failed");
      await expect(tile.getByTestId("retries")).toHaveText("↻1");
      await expect(tile.getByTestId("card_loop")).toHaveText("attempt 2 · 1 FAIL");
      await expect(page.getByText("Pantalla de ajustes")).toHaveCount(0);
      await expect(page.locator("select, input[type=checkbox]")).toHaveCount(0);
    });
    test(`card-detail-${theme}-${device}`, async ({ page }) => {
      await shoot(page, hub, `/card/${DRAWER_ID}`, "card-detail", theme, device, "feedback_loop");
      await expect(page.getByTestId("card_header")).toContainText(`${short} · demo-app`);
      await expect(page.getByTestId("card_status")).toHaveText("In progress");
      await expect(page.getByTestId("card_assignees")).toContainText("Kai, Vera");
      await expect(page.getByTestId("feedback_loop")).toContainText("Attempt 1: FAIL by You");
      await expect(page.getByTestId("feature_map")).toContainText("login-after.png");
      await expect(page.getByTestId("ev_file_row")).toHaveCount(3);
      await expect(page.getByTestId("verdict_chip")).toHaveText("FAIL");
      await expect(page.getByTestId("comment_field")).toBeVisible();
      await expect(page.locator("select, input[type=checkbox]")).toHaveCount(0);
    });
  });
}

// Estados extra sin pareja Compose (evidencia de la tarjeta): backlog aparte,
// menú «Move to…», visor de evidencia, cerradas vacías y escritorio.
const RUN = new URL("../../.potion/runs/cc3fc67a-79ad-483c-a835-62b82c8a70e7/", import.meta.url).pathname;
test.describe("board extra states", () => {
  test.use({ deviceScaleFactor: 2, reducedMotion: "reduce" });
  test("backlog, move menu, evidence, closed and desktop", async ({ page }) => {
    const q = (theme: string) => `token=${hub.token}&theme=${theme}`;
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(`${hub.httpUrl}/board?${q("dark")}`);
    await page.getByTestId("board_tab_backlog").click();
    await expect(page.getByTestId("board_status_all")).toHaveText("All 4");
    await expect(page.getByTestId("board_status_ready")).toHaveText("Ready 2");
    await expect(page.getByText("Notificaciones push con acciones").first()).toBeVisible();
    await page.screenshot({ path: `${RUN}board-backlog-dark-phone.png` });
    await page.getByTestId("board_status_ready").click();
    await expect(page.getByText("Notificaciones push con acciones")).toHaveCount(0);
    await page.getByTestId("board_tab_closed").click();
    await expect(page.getByTestId("board_empty")).toBeVisible();
    await page.screenshot({ path: `${RUN}board-closed-empty-dark-phone.png` });
    await page.getByTestId("board_new").click();
    await expect(page.getByTestId("new_card_sheet")).toBeVisible();
    await page.screenshot({ path: `${RUN}board-new-card-dark-phone.png` });
    await page.keyboard.press("Escape");

    await page.goto(`${hub.httpUrl}/card/${DRAWER_ID}?${q("light")}`);
    await page.getByTestId("card_move").click();
    await expect(page.getByTestId("card_move_menu")).toBeVisible();
    await expect(page.getByTestId("card_move_verified")).toContainText("Needs a PASS from another session");
    await page.screenshot({ path: `${RUN}card-move-menu-light-phone.png` });
    await page.keyboard.press("Escape");
    await page.getByTestId("card_move_blocked").waitFor({ state: "detached" });
    await page.getByTestId("card_move").click();
    await page.getByTestId("card_move_blocked").click();
    await expect(page.getByTestId("block_sheet")).toBeVisible();
    await expect(page.getByTestId("card_move_go")).toBeDisabled();
    await page.screenshot({ path: `${RUN}card-block-reason-light-phone.png` });
    await page.keyboard.press("Escape");
    await page.getByTestId("ev_file_row").first().click();
    await expect(page.getByTestId("evidence_viewer")).toBeVisible();
    await page.getByTestId("evidence_viewer").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${RUN}card-evidence-viewer-light-phone.png` });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${hub.httpUrl}/board?${q("dark")}`);
    await expect(page.getByTestId("sidebar")).toBeVisible();
    await expect(page.getByTestId("board_chip_live")).toBeVisible();
    await page.screenshot({ path: `${RUN}board-wide-dark-desktop.png` });
    await page.goto(`${hub.httpUrl}/card/${DRAWER_ID}?${q("dark")}`);
    await expect(page.getByTestId("feedback_loop")).toBeVisible();
    await page.screenshot({ path: `${RUN}card-detail-wide-dark-desktop.png`, fullPage: true });
  });
});
