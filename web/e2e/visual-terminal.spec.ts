// Pestaña Terminal (tarjeta b01d4c61, terminal-y-tareas.md): shell y salida de
// una tarea en teléfono y tableta, claro y oscuro; los demás estados, aparte.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { COMBOS, DEVICES, OUT_DIR, startComposeHub, type ComposeHub, type Device, type Theme } from "./visual/compose-hub.ts";
import { seedPanel } from "./visual/panel-seed.ts";
import { routeTerminal, shellEnv, typeLine, type TerminalHub } from "./visual/terminal-seed.ts";

const RUN = new URL("../../.potion/runs/b01d4c61-7b64-47e3-9a49-75dd869b5ecb/", import.meta.url).pathname;
let hub: ComposeHub;
// Un hub por test: cada navegador nuevo abre su shell y el hub admite 8.
test.beforeEach(async () => {
  hub = await startComposeHub({ env: shellEnv() });
  seedPanel(hub.home);
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(RUN, { recursive: true });
});
test.afterEach(() => hub?.stop());

const shot = (page: Page, dir: string, name: string) => page.screenshot({ path: join(dir, `${name}.png`) });
const COLORS = "clear; printf '\\e[41;97m  red  \\e[42;30m green \\e[44;97m blue \\e[0m \\e[33m\\uf07b src \\e[36m\\ue718 node \\e[31m\\ue7a8 rust\\e[0m\\n'";

async function open(page: Page, theme: Theme, size: { width: number; height: number }): Promise<TerminalHub> {
  const net = await routeTerminal(page);
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.goto(`${hub.httpUrl}/session/s-panel?token=${hub.token}&theme=${theme}`);
  await page.getByTestId("open_agent_btn").click();
  await page.getByTestId("panel_tab_terminal").click();
  const rows = page.getByTestId("shell_terminal").locator(".xterm-rows");
  await expect(rows).toContainText("❯", { timeout: 15_000 });
  await typeLine(page, COLORS);
  await expect(rows).toContainText("rust");
  return net;
}

for (const { theme, device } of COMBOS as Array<{ theme: Theme; device: Device }>) {
  test.describe(`${theme} ${device}`, () => {
    test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });
    test(`terminal ${theme} ${device}`, async ({ page }) => {
      const tag = `${theme}-${device}`;
      await open(page, theme, DEVICES[device]);
      await shot(page, OUT_DIR, `panel-terminal-${tag}`);
      await page.getByTestId("command:t1").click();
      await expect(page.getByTestId("command_output").locator(".xterm-rows")).toContainText("listening on");
      await shot(page, OUT_DIR, `panel-task-${tag}`);
    });
  });
}

test.describe("extra states", () => {
  test.use({ deviceScaleFactor: 2, reducedMotion: "reduce" });
  for (const theme of ["light", "dark"] as const) {
    test(`ended, offline, Ctrl, unreadable command and desktop ${theme}`, async ({ page }) => {
      const net = await open(page, theme, DEVICES.phone);
      await page.getByTestId("key_Ctrl").click();
      await shot(page, RUN, `terminal-ctrl-${theme}-phone`);
      await page.getByTestId("key_Ctrl").click();
      await page.getByTestId("command:t3").click();
      await expect(page.getByTestId("command_output")).toContainText("has ended");
      await shot(page, RUN, `task-gone-${theme}-phone`);
      await page.getByTestId("command_back").click();
      await page.getByTestId("command:t1").click();
      await expect(page.getByTestId("command_output").locator(".xterm-rows")).toContainText("listening on");
      net.setOutput(null);
      net.change({ commandId: "t1", status: "stopped", endedAt: Date.now() });
      await expect(page.getByTestId("command_notice")).toContainText("has ended");
      await shot(page, RUN, `task-last-output-${theme}-phone`);
      await page.getByTestId("command_back").click();
      await expect(page.getByTestId("shell_terminal").locator(".xterm-rows")).toContainText("rust");
      net.down(true);
      await expect(page.getByTestId("terminal_notice")).toContainText("Can't reach");
      await shot(page, RUN, `terminal-offline-${theme}-phone`);
      net.down(false);
      await page.getByTestId("terminal_restart").click();
      await expect(page.getByTestId("terminal_notice")).toHaveCount(0);
      await typeLine(page, "exit");
      await expect(page.getByTestId("terminal_notice")).toContainText("Shell exited.");
      await shot(page, RUN, `terminal-ended-${theme}-phone`);
      await page.getByTestId("terminal_restart").click();
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(page.getByTestId("agent_panel")).toBeVisible();
      await expect(page.getByTestId("shell_terminal").locator(".xterm-rows")).toContainText("❯");
      await typeLine(page, "seq 1 200 | less");
      await expect(page.getByTestId("shell_terminal").locator(".xterm-rows")).toContainText("20");
      await shot(page, RUN, `terminal-less-${theme}-desktop`);
    });
  }
});
