// E2E del panel del agente (panel-agente.md W1-W12 y chat.md estado 22) contra
// un hub de prueba real con un repo git real.
import { expect, test, type Page } from "@playwright/test";
import { startComposeHub, type ComposeHub } from "./visual/compose-hub.ts";
import { mockLive, seedPanel } from "./visual/panel-seed.ts";

let hub: ComposeHub;
test.beforeAll(async () => {
  hub = await startComposeHub();
  seedPanel(hub.home);
});
test.afterAll(() => hub?.stop());

const PHONE = { width: 412, height: 915 };
const DESKTOP = { width: 1280, height: 800 };

async function openChat(page: Page, size: { width: number; height: number }, id = "s-panel"): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(`${hub.httpUrl}/session/${id}?token=${hub.token}&theme=light`);
  await expect(page.getByTestId("chat_header")).toBeVisible({ timeout: 15_000 });
}

test("chat: no thread strip above the composer; the feed notice stays", async ({ page }) => {
  await openChat(page, PHONE);
  await expect(page.getByTestId("chat_feed").getByTestId("agent_notice_row")).toContainText("Rex replied →", { timeout: 15_000 });
  await expect(page.getByTestId("thread_strip")).toHaveCount(0);
  await expect(page.getByTestId("agent_notice_row")).toHaveCount(1);
});

test("phone: the sheet opens and closes by button, backdrop and Escape", async ({ page }) => {
  await openChat(page, PHONE);
  const sheet = page.getByTestId("agent_panel_sheet");
  const open = page.getByTestId("open_agent_btn");
  await expect(sheet).toHaveCount(0);
  // Con cuatro botones en 412 px el estado se lee entero y el botón sigue redondo.
  const box = (await open.boundingBox())!;
  expect(Math.abs(box.width - box.height)).toBeLessThan(1);
  expect(await page.getByTestId("chat_state").evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  for (const close of [
    () => page.getByTestId("kit_sheet_close").click(),
    () => page.mouse.click(200, 40),
    () => page.keyboard.press("Escape"),
  ]) {
    await open.click();
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId("agent_now")).toContainText("Kai · Ready");
    await close();
    await expect(sheet).toHaveCount(0);
  }
});

test("desktop: side column next to the chat, closed from the header or its own button", async ({ page }) => {
  await openChat(page, DESKTOP);
  const panel = page.getByTestId("agent_panel");
  await page.getByTestId("open_agent_btn").click();
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("agent_panel_sheet")).toHaveCount(0);
  const chat = (await page.getByTestId("chat_view").boundingBox())!;
  const side = (await panel.boundingBox())!;
  expect(side.x).toBeGreaterThanOrEqual(chat.x + chat.width - 1);
  expect(chat.width).toBeGreaterThanOrEqual(400);
  await page.getByTestId("open_agent_btn").click();
  await expect(panel).toHaveCount(0);
  await page.getByTestId("open_agent_btn").click();
  await page.getByTestId("agent_panel_close").click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId("composer")).toBeVisible();
});

test("threads: one row per agent, newest first, opens its thread; the rest go to /agent-sessions", async ({ page }) => {
  await openChat(page, PHONE);
  await page.getByTestId("open_agent_btn").click();
  const rows = page.locator('[data-testid^="agent_thread_"]');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Review the README");
  await expect(rows.nth(0)).toContainText("Rex · Ready");
  await expect(rows.nth(0)).toContainText("min ago");
  await expect(rows.nth(1)).toContainText("Vera · Stopped");
  await expect(rows.nth(2)).toContainText("Ada");
  await expect(page.getByTestId("agent_threads_more")).toHaveText("3 more");
  await rows.nth(0).click();
  await expect(page).toHaveURL(/\/session\/s-p-rex$/);
  await expect(page.getByTestId("thread_view")).toContainText("Reading the README now.");
  await page.goBack();
  await page.getByTestId("open_agent_btn").click();
  await page.getByTestId("agent_threads_more").click();
  await expect(page).toHaveURL(/\/agent-sessions$/);
});

test("summary, plan reader and live rows", async ({ page }) => {
  await mockLive(page);
  await openChat(page, PHONE);
  await page.getByTestId("open_agent_btn").click();
  await expect(page.getByTestId("agent_context")).toContainText("26 %");
  await expect(page.getByTestId("agent_changes_row")).toContainText("3 files");
  await expect(page.getByTestId("agent_commands_row")).toHaveText("1 running");
  await expect(page.getByTestId("agent_connector_plugin:slack:slack")).toHaveText("slackNeeds sign-in");
  await page.getByTestId("agent_plan_row").click();
  await expect(page.getByTestId("plan_reader")).toContainText("Get a newcomer running in five minutes.");
  await expect(page.getByTestId("plan_reader")).toContainText("v2 · 2 comments");
  await page.getByTestId("plan_back").click();
  await page.getByTestId("agent_output_demo").click();
  await expect(page).toHaveURL(/\/gallery\/view\?/);
});

test("changes: a file's diff opens and closes, one at a time", async ({ page }) => {
  await openChat(page, PHONE);
  await page.getByTestId("open_agent_btn").click();
  await page.getByTestId("agent_changes_row").click();
  await expect(page.getByTestId("panel_tab_changes")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("agent_panel_sheet")).toContainText("Branch · feat/readme");
  const row = (name: string) => page.getByTestId("change_row").filter({ hasText: name });
  await row("README.md").click();
  const diff = page.getByTestId("file_diff");
  await expect(diff).toContainText("+Run `bun install` once.");
  await expect(diff).toContainText("-A tiny to-do list.");
  await expect(diff).not.toContainText("diff --git");
  await expect(row("LICENSE")).toContainText("new");
  await row("LICENSE").click();
  await expect(diff).toHaveCount(1);
  await expect(diff).toContainText("+MIT License");
  await row("LICENSE").click();
  await expect(diff).toHaveCount(0);
  // La página no se desborda: el scroll horizontal es del diff.
  await row("TodoList.tsx").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
});

test("empty session: every section says so, and a folder without git", async ({ page }) => {
  await openChat(page, PHONE, "s-panel-empty");
  await page.getByTestId("open_agent_btn").click();
  const sheet = page.getByTestId("agent_panel_sheet");
  for (const t of ["No messages yet", "Measured when the first turn ends", "No plan yet", "Not a git repository", "None running", "No outputs yet", "Listed when the session starts"]) {
    await expect(sheet).toContainText(t);
  }
  await expect(sheet).not.toContainText("Agent threads");
  await page.getByTestId("panel_tab_changes").click();
  await expect(sheet).toContainText("This folder isn't a git repository");
});
