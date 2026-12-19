// E2E de la pestaña Terminal (terminal-y-tareas.md, estados de la web) contra
// una shell real del hub de prueba.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { startComposeHub, type ComposeHub } from "./visual/compose-hub.ts";
import { seedPanel } from "./visual/panel-seed.ts";
import { routeTerminal, shellEnv, typeLine } from "./visual/terminal-seed.ts";

let hub: ComposeHub;
// Un hub por test: cada navegador nuevo abre su shell y el hub admite 8.
test.beforeEach(async () => {
  hub = await startComposeHub({ env: shellEnv() });
  seedPanel(hub.home);
});
test.afterEach(() => hub?.stop());

const PHONE = { width: 412, height: 915 };
const DESKTOP = { width: 1280, height: 800 };

/** Las filas que pinta xterm, como texto. */
const rows = (page: Page): Locator => page.getByTestId("shell_terminal").locator(".xterm-rows");

async function openTerminal(page: Page, size: { width: number; height: number }, id = "s-panel"): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(`${hub.httpUrl}/session/${id}?token=${hub.token}&theme=dark`);
  await page.getByTestId("open_agent_btn").click();
  await page.getByTestId("panel_tab_terminal").click();
  await expect(rows(page)).toContainText("❯", { timeout: 15_000 });
}

test("shell: runs commands in colour, and the sheet never scrolls sideways", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (m) => m.text().includes("Content Security Policy") && blocked.push(m.text()));
  await openTerminal(page, PHONE, "s-panel-empty");
  await expect(page.getByTestId("background_commands")).toHaveCount(0);
  await typeLine(page, "printf '\\033[38;2;255;0;0mred\\033[0m %s\\n' $((20+22))");
  await expect(rows(page)).toContainText("red 42");
  const color = await rows(page).locator("span", { hasText: /^red$/ }).last().evaluate((e) => getComputedStyle(e).color);
  expect(color).toBe("rgb(255, 0, 0)");
  expect(blocked).toEqual([]);
  // La shell mide lo mismo que el emulador: la línea más ancha cabe.
  await typeLine(page, "echo size=$(stty size)");
  await expect(rows(page)).toContainText(/size=\d+ \d+/);
  const [, shellRows] = /size=(\d+) \d+/.exec(await rows(page).innerText())!;
  expect(await rows(page).locator("> div").count()).toBe(Number(shellRows));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
});

test("phone keys: Tab completes, arrows walk the history, Ctrl stays on for the next key", async ({ page }) => {
  await openTerminal(page, PHONE);
  const screen = page.getByTestId("shell_terminal").locator(".xterm-screen");
  await screen.click();
  await page.keyboard.type("cd /usr/shar");
  await page.getByTestId("key_Tab").click();
  await expect(rows(page)).toContainText("cd /usr/share/");
  await page.keyboard.press("Enter");
  await typeLine(page, "echo $PWD-ok");
  await expect(rows(page)).toContainText("/usr/share-ok");
  // El foco sigue en la terminal después de tocar la barra.
  await page.getByTestId("key_Up").click();
  await page.keyboard.type(" again");
  await page.keyboard.press("Enter");
  await expect(rows(page)).toContainText("/usr/share-ok again");
  await typeLine(page, "sleep 60; echo never");
  const ctrl = page.getByTestId("key_Ctrl");
  await ctrl.click();
  await expect(ctrl).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("c");
  await expect(ctrl).toHaveAttribute("aria-pressed", "false");
  await expect(rows(page)).toContainText("^C");
  await typeLine(page, "echo back-$((1+1))");
  await expect(rows(page)).toContainText("back-2");
  for (const k of ["Esc", "Down", "Left", "Right", "Pipe", "Tilde"]) {
    const box = (await page.getByTestId(`key_${k}`).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
});

test("alternate screen: less takes over, its keys work, and the prompt comes back", async ({ page }) => {
  await openTerminal(page, PHONE);
  await typeLine(page, "clear; echo before");
  await typeLine(page, "seq 1 500 | less");
  await expect(rows(page)).not.toContainText("before");
  await page.getByTestId("key_Down").click();
  await expect(rows(page).locator("> div").first()).toHaveText(/^2\s*$/);
  // Escape es de la shell: la hoja no se cierra.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("agent_panel_sheet")).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.type("q");
  await expect(rows(page)).toContainText("before");
});

test("resume: closing the panel or reloading keeps the same shell", async ({ page }) => {
  await openTerminal(page, PHONE);
  await typeLine(page, "clear; KEEP=same-shell; echo first-$KEEP");
  await expect(rows(page)).toContainText("first-same-shell");
  await page.getByTestId("kit_sheet_close").click();
  await expect(page.getByTestId("shell_terminal")).toHaveCount(0);
  await page.getByTestId("open_agent_btn").click();
  await page.getByTestId("panel_tab_terminal").click();
  await expect(rows(page)).toContainText("first-same-shell");
  await page.reload();
  await page.getByTestId("open_agent_btn").click();
  await page.getByTestId("panel_tab_terminal").click();
  await expect(rows(page)).toContainText("first-same-shell");
  await typeLine(page, "echo second-$KEEP");
  await expect(rows(page)).toContainText("second-same-shell");
});

test("exit: says so and opens a new shell on request", async ({ page }) => {
  await openTerminal(page, PHONE);
  await typeLine(page, "clear; OLD=1; exit");
  const notice = page.getByTestId("terminal_notice");
  await expect(notice).toContainText("Shell exited.");
  await expect(page.getByTestId("terminal_restart")).toHaveText("New shell");
  await page.getByTestId("terminal_restart").click();
  await expect(notice).toHaveCount(0);
  await typeLine(page, "echo old=[$OLD]");
  await expect(rows(page)).toContainText("old=[]");
});

test("hub down: the error and Retry, typing is dropped, and the same shell comes back", async ({ page }) => {
  const net = await routeTerminal(page);
  await openTerminal(page, PHONE);
  await typeLine(page, "clear; echo alive");
  await expect(rows(page)).toContainText("alive");
  net.down(true);
  const notice = page.getByTestId("terminal_notice");
  await expect(notice).toContainText("Can't reach the hub");
  await expect(page.getByTestId("terminal_restart")).toHaveText("Retry");
  await typeLine(page, "echo ghost");
  net.down(false);
  await page.getByTestId("terminal_restart").click();
  await expect(notice).toHaveCount(0);
  await expect(rows(page)).toContainText("alive");
  await typeLine(page, "echo after-$((1+1))");
  await expect(rows(page)).toContainText("after-2");
  await expect(rows(page)).not.toContainText("ghost");
});

test("background commands: live output, stop, and an unreadable one", async ({ page }) => {
  const net = await routeTerminal(page);
  await page.setViewportSize(PHONE);
  await page.goto(`${hub.httpUrl}/session/s-panel?token=${hub.token}&theme=light`);
  await page.getByTestId("open_agent_btn").click();
  await page.getByTestId("agent_commands_row").click();
  await expect(page.getByTestId("panel_tab_terminal")).toHaveAttribute("aria-selected", "true");
  const list = page.getByTestId("background_commands");
  await expect(list).toContainText("Background commands1 running");
  await expect(page.getByTestId("command:t2")).toContainText("Failed · 12 min ago");
  await page.getByTestId("command:t1").click();
  const out = page.getByTestId("command_output");
  await expect(out.locator(".xterm-rows")).toContainText("compiled 312 modules");
  // Cada línea empieza en la primera columna, sin \r en la salida.
  await expect(out.locator(".xterm-rows > div").nth(1)).toHaveText(/^listening on/);
  net.setOutput("\x1b[32m✓\x1b[0m compiled 312 modules\nlistening on http://localhost:3000\nGET / 200\n");
  await expect(out.locator(".xterm-rows")).toContainText("GET / 200");
  await page.getByTestId("stop_command_btn").click();
  await expect(page.getByTestId("command_status")).toHaveText("Stopped");
  await expect(page.getByTestId("stop_command_btn")).toHaveCount(0);
  expect(net.asked.filter((a) => a.type === "command.stop").map((a) => a.payload)).toEqual([{ sessionId: "s-panel", commandId: "t1" }]);
  await page.getByTestId("command_back").click();
  await expect(list).toContainText("0 running");
  await page.getByTestId("command:t3").click();
  await expect(out).toContainText("The session that ran it has ended");
  // En la salida Escape cierra la hoja: no hay shell que lo necesite.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("agent_panel_sheet")).toHaveCount(0);
});

test("hub restarted: the old shell is gone and a new one opens by itself", async ({ page }) => {
  await openTerminal(page, PHONE);
  await typeLine(page, "clear; OLD=1; echo first-$((1+1))");
  await expect(rows(page)).toContainText("first-2");
  await hub.restart();
  await expect(page.getByTestId("terminal_notice")).toHaveCount(0, { timeout: 30_000 });
  await expect(rows(page)).not.toContainText("first-2", { timeout: 30_000 });
  await expect(rows(page)).toContainText("❯");
  await typeLine(page, "echo old=[$OLD]");
  await expect(rows(page)).toContainText("old=[]");
});

async function openCommands(page: Page): Promise<void> {
  await page.setViewportSize(PHONE);
  await page.goto(`${hub.httpUrl}/session/s-panel?token=${hub.token}&theme=light`);
  await page.getByTestId("open_agent_btn").click();
  await page.getByTestId("panel_tab_terminal").click();
  await expect(page.getByTestId("command:t1")).toContainText("Running");
}

test("commands after a reconnect: what ended meanwhile is no longer running", async ({ page }) => {
  const net = await routeTerminal(page);
  await openCommands(page);
  net.down(true);
  await expect(page.getByTestId("terminal_notice")).toContainText("Can't reach the hub");
  net.setCommands((all) => all.map((t) => (t.commandId === "t1" ? { ...t, status: "completed", endedAt: Date.now() } : t)));
  net.down(false);
  await page.getByTestId("terminal_restart").click();
  await expect(page.getByTestId("command:t1")).toContainText("Done · now");
  await expect(page.getByTestId("background_commands")).toContainText("0 running");
});

test("open output when the hub restarts: stopped, with the last output and why", async ({ page }) => {
  const net = await routeTerminal(page);
  await openCommands(page);
  await page.getByTestId("command:t1").click();
  const out = page.getByTestId("command_output");
  await expect(out.locator(".xterm-rows")).toContainText("compiled 312 modules");
  net.down(true);
  await expect(page.getByTestId("command_notice")).toContainText("Can't reach the hub");
  await expect(page.getByTestId("stop_command_btn")).toBeDisabled();
  net.setCommands(() => []);
  net.setOutput(null);
  net.down(false);
  await expect(page.getByTestId("command_status")).toHaveText("Stopped", { timeout: 15_000 });
  await expect(page.getByTestId("stop_command_btn")).toHaveCount(0);
  await expect(page.getByTestId("command_notice")).toHaveText("The session that ran it has ended. This is the last output read.");
  await expect(out.locator(".xterm-rows")).toContainText("compiled 312 modules");
  await page.getByTestId("command_back").click();
  await expect(page.getByTestId("background_commands")).toHaveCount(0);
});

test("output: cut to 8 KB, still empty, and an error with Retry", async ({ page }) => {
  const net = await routeTerminal(page);
  await openCommands(page);
  const out = page.getByTestId("command_output");
  await page.getByTestId("command:t2").click();
  await expect(out).toContainText("Showing the last 8 KB.");
  await page.getByTestId("command_back").click();
  net.setOutput("");
  await page.getByTestId("command:t1").click();
  await expect(out).toContainText("No output yet.");
  await expect(out).not.toContainText("Showing the last 8 KB.");
  await page.getByTestId("command_back").click();
  net.setOutput("error");
  await page.getByTestId("command:t2").click();
  await expect(out).toContainText("Couldn't load the output.");
  net.setOutput("1 fail\n");
  await page.getByTestId("command_retry").click();
  await expect(out.locator(".xterm-rows")).toContainText("1 fail");
  await expect(page.getByTestId("command_retry")).toHaveCount(0);
});

test("desktop column: focused on open, no key bar", async ({ page }) => {
  await openTerminal(page, DESKTOP);
  await expect(page.getByTestId("agent_panel")).toBeVisible();
  await expect(page.getByTestId("terminal_keys")).toHaveCount(0);
  await page.keyboard.type("clear; echo typed-$((1+1))");
  await page.keyboard.press("Enter");
  await expect(rows(page)).toContainText("typed-2");
});

/** Simula el teclado del sistema (320 px) y comprueba que la barra queda encima. */
async function showKeyboard(page: Page, height: number): Promise<void> {
  await page.evaluate(() => {
    const vv = window.visualViewport!;
    const visible = vv.height - 320;
    Object.defineProperty(vv, "height", { configurable: true, get: () => visible });
    vv.dispatchEvent(new Event("resize"));
  });
  const bar = page.getByTestId("terminal_keys");
  await expect.poll(async () => { const b = (await bar.boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(height - 320);
}

test.describe("touch column", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: DESKTOP });
  test("a wide touch screen has the keys, above the keyboard too", async ({ page }) => {
    await openTerminal(page, DESKTOP);
    await expect(page.getByTestId("agent_panel")).toBeVisible();
    await showKeyboard(page, DESKTOP.height);
    await expect(page.getByTestId("shell_terminal")).toBeInViewport();
  });
});

test.describe("touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: PHONE });
  test("a finger scrolls the history and less, and the sheet rises above the keyboard", async ({ page }) => {
    await openTerminal(page, PHONE);
    await typeLine(page, "clear; seq 1000 1200");
    await expect(rows(page)).toContainText("1200");
    const box = (await page.getByTestId("shell_terminal").boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const x = box.x + 100;
    const touch = (type: string, y?: number) => cdp.send("Input.dispatchTouchEvent", { type: type as "touchMove", touchPoints: y === undefined ? [] : [{ x, y }] });
    await touch("touchStart", box.y + 40);
    for (let d = 20; d <= 240; d += 20) await touch("touchMove", box.y + 40 + d);
    await touch("touchEnd");
    // El texto sigue al dedo: 240 px hacia abajo enseñan lo anterior.
    await expect(rows(page)).not.toContainText("1200");
    await typeLine(page, "seq 1 500 | less");
    await expect(rows(page).locator("> div").first()).toHaveText(/^1\s*$/);
    await touch("touchStart", box.y + 200);
    for (let d = 10; d <= 100; d += 10) await touch("touchMove", box.y + 200 - d);
    await touch("touchEnd");
    await expect(rows(page).locator("> div").first()).toHaveText(/^[5-9]\s*$/);
    await page.keyboard.type("q");
    // Chromium sin ventana no tiene teclado: se simula su efecto en visualViewport.
    await showKeyboard(page, PHONE.height);
    const sheet = (await page.getByTestId("kit_sheet_panel").boundingBox())!;
    expect(sheet.y).toBeGreaterThanOrEqual(0);
  });
});
