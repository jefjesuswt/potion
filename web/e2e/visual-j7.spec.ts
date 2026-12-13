// J7 (tarjeta 04f9818b): pantalla de Routines en docs/visual/web/routines-*.png,
// teléfono 412×915 y tableta 800×1280, claro y oscuro (datos en
// web/e2e/visual/routines-seed.ts), pareja de docs/visual/compose/routines-*.png
// (RoutinesShotsTest de Compose Desktop, mismos datos; comparacion.md, J7). El resto de estados del feature map
// (editor, historial, vacío, error, escritorio) va a la carpeta de la tarjeta.
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { COMBOS, DEVICES, shoot, startComposeHub, type ComposeHub } from "./visual/compose-hub.ts";
import { seedRoutines } from "./visual/routines-seed.ts";

let hub: ComposeHub;
test.beforeAll(async () => {
  hub = await startComposeHub();
  seedRoutines(hub.home);
});
test.afterAll(() => hub?.stop());

for (const { device, theme } of COMBOS) {
  test.describe(`${device} ${theme}`, () => {
    test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });
    test(`routines-${theme}-${device}`, async ({ page }) => {
      await shoot(page, hub, "/routines", "routines", theme, device, "routine_item_rt-deps");
      await expect(page.getByTestId("screen_back")).toBeVisible();
      await expect(page.getByTestId("routine_new")).toHaveText("New routine");
      await expect(page.getByTestId("routine_schedule_rt-deps")).toContainText("Weekdays at 09:00");
      await expect(page.getByTestId("routine_schedule_rt-deps")).toContainText("0 9 * * 1-5 · America/Caracas");
      await expect(page.getByTestId("routine_schedule_rt-deps")).toContainText("· your time");
      await expect(page.getByTestId("routine_footer_rt-deps")).toContainText('42 s · "2 minor bumps, nothing risky"');
      await expect(page.getByTestId("routine_state_rt-repo")).toHaveText("Failing");
      await expect(page.locator("select")).toHaveCount(0);
    });
  });
}

const RUN = new URL("../../.potion/runs/04f9818b-135f-4696-9191-341ca083a4c4/", import.meta.url).pathname;
const snap = async (page: Page, name: string) => {
  mkdirSync(RUN, { recursive: true });
  await page.screenshot({ path: join(RUN, `${name}.png`) });
};
const open = async (page: Page, path: string, theme: "light" | "dark", width = 412, height = 915) => {
  await page.setViewportSize({ width, height });
  await page.goto(`${hub.httpUrl}${path}${path.includes("?") ? "&" : "?"}token=${hub.token}&theme=${theme}`);
};

test.describe("routines states", () => {
  test.use({ deviceScaleFactor: 2, reducedMotion: "reduce" });

  test("home button, sidebar entry and the states of each card", async ({ page }) => {
    await open(page, "/", "light");
    await page.getByTestId("home_routines").click();
    await expect(page.getByTestId("routines_list")).toBeVisible({ timeout: 15_000 });
    await snap(page, "home-to-routines-light-phone");
    // Pausada, fallando y en marcha (estados 3, 4 y 5), cada tarjeta entera.
    for (const [id, name, pill] of [
      ["rt-gates", "paused", "Paused"],
      ["rt-repo", "failing", "Failing"],
      ["rt-smoke", "running", "Running"],
    ] as const) {
      const card = page.getByTestId(`routine_item_${id}`);
      await card.scrollIntoViewIfNeeded();
      await expect(page.getByTestId(`routine_state_${id}`)).toHaveText(pill);
      await card.screenshot({ path: join(RUN, `card-${name}-light-phone.png`) });
    }
    await expect(page.getByTestId("routine_schedule_rt-gates")).toContainText("No next run");
    await expect(page.getByTestId("routine_footer_rt-repo")).toContainText("git log: not allowed with a pipe");
    // Escritorio: entrada en la barra lateral y rejilla de dos columnas.
    await open(page, "/", "dark", 1280, 900);
    await page.getByTestId("nav_routines").click();
    await expect(page.getByTestId("routines_list")).toBeVisible();
    await expect(page.getByTestId("screen_back")).toBeHidden();
    const a = await page.getByTestId("routine_item_rt-deps").boundingBox();
    const b = await page.getByTestId("routine_item_rt-repo").boundingBox();
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
    await snap(page, "routines-dark-desktop");
  });

  test("toggle pauses and resumes through routine.save", async ({ page }) => {
    await open(page, "/routines", "light");
    const toggle = page.getByTestId("routine_toggle_rt-cleanup");
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(page.getByTestId("routine_state_rt-cleanup")).toHaveText("Paused");
    await expect(page.getByTestId("routine_schedule_rt-cleanup")).toContainText("No next run");
    await toggle.click();
    await expect(page.getByTestId("routine_state_rt-cleanup")).toHaveCount(0);
    await expect(page.getByTestId("routine_schedule_rt-cleanup")).toContainText("Every Friday at 17:30");
  });

  test("history below its card, missed runs included", async ({ page }) => {
    for (const theme of ["light", "dark"] as const) {
      await open(page, "/routines", theme);
      await page.getByTestId("routine_runs_toggle_rt-repo").click();
      const runs = page.getByTestId("routine_runs_rt-repo");
      await expect(runs).toContainText("Missed while the hub was off");
      await expect(runs).toContainText("Failed");
      await expect(runs).toContainText("scheduled");
      await runs.scrollIntoViewIfNeeded();
      await snap(page, `history-${theme}-phone`);
    }
  });

  test("editor: create a weekly routine, cron preview and hub error", async ({ page }) => {
    for (const theme of ["light", "dark"] as const) {
      await open(page, "/routines", theme);
      await page.getByTestId("routine_new").click();
      await expect(page.getByTestId("routine_editor")).toBeVisible();
      await expect(page.getByTestId("routine_cron_next").locator("span")).toHaveCount(3);
      await snap(page, `editor-new-${theme}-phone`);
      await page.getByTestId("routine_editor_cancel").click();
    }
    // Cron que el hub no acepta: su error sale junto a Save (estado 9).
    await page.getByTestId("routine_new").click();
    await page.getByTestId("routine_name").fill("Release notes");
    await page.getByTestId("routine_persona_ada").click();
    await page.getByTestId("routine_prompt").fill("Draft the release notes from merged PRs.");
    await page.getByTestId("routine_cron").fill("0 9 * * 1-9");
    await page.getByTestId("routine_save").click();
    await expect(page.getByTestId("routine_editor_error")).toContainText(/cron/i);
    await page.getByTestId("routine_editor_error").scrollIntoViewIfNeeded();
    await snap(page, "editor-hub-error-light-phone");
    // Semanal: viernes 17:30, con un comando permitido.
    await page.getByTestId("routine_kind_weekly").click();
    await page.getByTestId("routine_day_5").click();
    await page.getByTestId("routine_hour").fill("17");
    await page.getByTestId("routine_minute").fill("30");
    await expect(page.getByTestId("routine_schedule_preview")).toContainText("Every Friday at 17:30");
    await page.getByTestId("routine_command").fill("git log");
    await page.getByTestId("routine_command_add").click();
    await expect(page.getByTestId("routine_command_remove_0")).toHaveText("git log");
    await page.getByTestId("routine_save").click();
    await expect(page.getByTestId("routine_editor")).toHaveCount(0);
    const created = page.getByTestId("routines_list").locator("article", { hasText: "Release notes" });
    await expect(created).toContainText("Every Friday at 17:30");
    await expect(created).toContainText("Ada · Coordinator · No environment");
    // Editar y borrar.
    await created.getByRole("button", { name: "Edit" }).click();
    await expect(page.getByTestId("routine_editor")).toContainText("Edit routine");
    // Borrar pide confirmar: el primer toque no borra nada y «Keep» vuelve atrás.
    await page.getByTestId("routine_delete").click();
    await expect(page.getByTestId("routine_delete_confirm")).toHaveText("Delete routine");
    await expect(page.getByTestId("routine_save")).toHaveCount(0);
    await snap(page, "editor-delete-confirm-light-phone");
    await page.getByTestId("routine_delete_keep").click();
    await expect(page.getByTestId("routine_save")).toBeVisible();
    await expect(page.getByTestId("routines_list").locator("article", { hasText: "Release notes" })).toHaveCount(1);
    await page.getByTestId("routine_delete").click();
    await page.getByTestId("routine_delete_confirm").click();
    await expect(page.getByTestId("routines_list").locator("article", { hasText: "Release notes" })).toHaveCount(0);
  });

  test("desktop editor is a side panel", async ({ page }) => {
    await open(page, "/routines", "light", 1280, 900);
    await page.getByTestId("routine_edit_rt-deps").click();
    await expect(page.getByTestId("routine_editor")).toBeVisible();
    await expect(page.getByTestId("routine_name")).toHaveValue("Dependency audit");
    await expect(page.getByTestId("routine_timezone")).toHaveValue("America/Caracas");
    // Una zona mal escrita avisa de la zona, no del cron, y la vista previa sigue.
    await page.getByTestId("routine_timezone").fill("America/Caracs");
    await expect(page.getByTestId("routine_timezone_warning")).toContainText("Unknown time zone");
    await expect(page.getByTestId("routine_editor")).not.toContainText("doesn't look like a cron");
    await expect(page.getByTestId("routine_cron_next").locator("span")).toHaveCount(3);
    await snap(page, "editor-edit-light-desktop");
  });

  test("error banner with the hub message", async ({ page }) => {
    await open(page, "/routines", "dark");
    await expect(page.getByTestId("routine_item_rt-gates")).toBeVisible();
    // Otro cliente la borra por detrás (sin evento): «Run now» devuelve el error del hub.
    const res = spawnSync("sqlite3", [join(hub.home, "hub.sqlite"), "DELETE FROM routines WHERE id = 'rt-gates';"], { encoding: "utf8" });
    expect(res.status).toBe(0);
    await page.getByTestId("routine_run_rt-gates").click();
    await expect(page.getByTestId("routines_error")).toContainText("not found");
    await snap(page, "error-dark-phone");
  });
});

test.describe("routines empty", () => {
  test.use({ deviceScaleFactor: 2, reducedMotion: "reduce" });
  test("empty state with an example and New routine", async ({ page }) => {
    const empty = await startComposeHub();
    try {
      for (const theme of ["light", "dark"] as const) {
        await page.setViewportSize({ width: 412, height: 915 });
        await page.goto(`${empty.httpUrl}/routines?token=${empty.token}&theme=${theme}`);
        await expect(page.getByTestId("routines_empty")).toContainText("Schedule work for your team");
        await expect(page.getByTestId("routines_empty")).toContainText("every weekday at 9");
        await expect(page.getByTestId("routines_empty_new")).toHaveText("New routine");
        await snap(page, `empty-${theme}-phone`);
      }
    } finally {
      empty.stop();
    }
  });
});
