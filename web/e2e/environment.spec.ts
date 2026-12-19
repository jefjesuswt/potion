// E2E de la pestaña Environment (panel-agente.md W3, W13-W16) y de la salud del
// repo (salud-del-repo.md, estados 1-4 y W1-W4) contra un hub de prueba real.
import { expect, test, type Page } from "@playwright/test";
import { startComposeHub, type ComposeHub } from "./visual/compose-hub.ts";
import { routeAnswers, seedEnvironment } from "./visual/environment-seed.ts";

let hub: ComposeHub;
let repo = "";
test.beforeAll(async () => {
  hub = await startComposeHub();
  repo = seedEnvironment(hub.home);
});
test.afterAll(() => hub?.stop());

const PHONE = { width: 412, height: 915 };

async function openPanel(page: Page, id = "s-panel", size = PHONE): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(`${hub.httpUrl}/session/${id}?token=${hub.token}&theme=light`);
  await page.getByTestId("open_agent_btn").click({ timeout: 15_000 });
}

test("five tabs fit in 360 px, in Compose's order, and can be touched", async ({ page }) => {
  for (const size of [{ width: 360, height: 740 }, { width: 1280, height: 800 }]) {
    await openPanel(page, "s-panel", size);
    const tabs = page.getByTestId("panel_tabs").getByRole("tab");
    const labels = (await tabs.allTextContents()).slice(0, 4);
    expect(labels).toEqual(["Agent", "Terminal", "Changes", "Environment"]);
    // Mientras Browser (otra tarjeta) no esté, una copia con su texto ocupa su sitio.
    await page.getByTestId("panel_tabs").evaluate((bar) => {
      if (bar.children.length >= 5) return;
      const copy = bar.children[0]!.cloneNode(true) as HTMLElement;
      copy.lastChild!.textContent = "Browser";
      bar.append(copy);
    });
    await expect(tabs).toHaveCount(5);
    const bar = (await page.getByTestId("panel_tabs").boundingBox())!;
    for (const tab of await tabs.all()) {
      const box = (await tab.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(bar.x + bar.width + 0.5);
      expect(await tab.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    }
    expect(await page.getByTestId("panel_tabs").evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  }
});

test("the Agent summary rows open the Environment tab", async ({ page }) => {
  await openPanel(page);
  for (const row of ["agent_env_folder", "agent_env_branch", "agent_env_model"]) {
    await page.getByTestId("panel_tab_agent").click();
    await page.getByTestId(row).click();
    await expect(page.getByTestId("panel_tab_environment")).toHaveAttribute("aria-selected", "true");
  }
  const tab = page.getByTestId("environment_tab");
  for (const t of [repo, "feat/readme", "Haiku", "Medium", "26 %", "Kai's memory", "2 notes", "Background sessions"]) await expect(tab).toContainText(t);
  await expect(page.getByTestId("memory_note").first()).toContainText("Bun, not npm");
  const sessions = page.locator('[data-testid^="env_session_"]');
  await expect(sessions).toHaveCount(6);
  await sessions.first().click();
  await expect(page).toHaveURL(/\/session\/s-p-rex$/);
});

test("health: checking, then gaps, then Harden repo adds one Backlog card", async ({ page }) => {
  const rules = await routeAnswers(page);
  rules.set("fs.health", "hold");
  await openPanel(page);
  await page.getByTestId("panel_tab_environment").click();
  const section = page.getByRole("region", { name: "Repo health" });
  await expect(section).toContainText("Checking…");
  rules.delete("fs.health");
  await page.getByTestId("panel_tab_agent").click();
  await page.getByTestId("panel_tab_environment").click();
  await expect(section).toContainText("1/5");
  await expect(page.getByTestId("health_tests")).toHaveAttribute("data-ok", "true");
  await expect(page.getByTestId("health_lint")).toHaveAttribute("data-ok", "false");
  await expect(page.getByTestId("health_lint")).toContainText("No linter config found.");

  rules.set("card.create", "fail");
  await page.getByTestId("harden_repo").click();
  await expect(page.getByTestId("harden_error")).toHaveText("Couldn't create the card.");
  rules.delete("card.create");
  await page.getByTestId("harden_repo").click();
  const title = "Harden repo: gates harness, linter or formatter, feature maps, ci";
  await expect(page.getByTestId("harden_notice")).toHaveText(`Added to Backlog: «${title}»`);
  await expect(page.getByTestId("harden_repo")).toHaveCount(0);

  await page.goto(`${hub.httpUrl}/board?token=${hub.token}`);
  await page.getByRole("tab", { name: /Backlog/ }).click();
  await expect(page.getByText(title)).toHaveCount(1);
});

test("health: complete repo has no button", async ({ page }) => {
  await openPanel(page, "s-env-full");
  await page.getByTestId("panel_tab_environment").click();
  await expect(page.getByRole("region", { name: "Repo health" })).toContainText("5/5");
  await expect(page.getByTestId("harden_repo")).toHaveCount(0);
  await expect(page.getByTestId("environment_tab")).toContainText("No notes yet. Rex saves what it learns in its MEMORY.md.");
  await expect(page.getByTestId("environment_tab")).toContainText("This session hasn't started any others.");
  await expect(page.getByTestId("environment_tab")).toContainText("Not a git repository");
});

test("health and memory errors can be retried", async ({ page }) => {
  const rules = await routeAnswers(page);
  rules.set("fs.health", "fail").set("persona.memory", "fail");
  await openPanel(page);
  await page.getByTestId("panel_tab_environment").click();
  await expect(page.getByTestId("environment_tab")).toContainText("Couldn't check the repo.");
  await expect(page.getByTestId("environment_tab")).toContainText("Couldn't load the notes.");
  rules.clear();
  await page.getByTestId("health_retry").click();
  await page.getByTestId("memory_retry").click();
  await expect(page.getByTestId("repo_health")).toBeVisible();
  await expect(page.getByTestId("memory_note")).toHaveCount(2);
});
