// E2E de la pestaña Browser (browser.md, W1-W9) contra el Chromium real del hub
// de prueba y una página local que cuenta lo que le llega.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { startComposeHub, type ComposeHub } from "./visual/compose-hub.ts";
import { ask, chromiums, killChromium, openPage, routeBrowser, startSite, type Site } from "./visual/browser-seed.ts";
import { seedPanel } from "./visual/panel-seed.ts";

let hub: ComposeHub;
let site: Site;
let project: string;
test.beforeAll(async () => {
  hub = await startComposeHub();
  project = seedPanel(hub.home);
  site = await startSite();
});
test.afterAll(async () => {
  hub?.stop();
  site?.stop();
  // La RAM es de todos: el hub se lleva su Chromium al cerrar.
  await expect.poll(() => chromiums(hub), { timeout: 15_000 }).toBe(0);
});

const PHONE = { width: 412, height: 915 };
const DESKTOP = { width: 1280, height: 800 };
const screen = (page: Page): Locator => page.getByTestId("browser_screen");

async function openTab(page: Page, size: { width: number; height: number }, id = "s-panel"): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(`${hub.httpUrl}/session/${id}?token=${hub.token}&theme=light`);
  await page.getByTestId("open_agent_btn").click();
  await page.getByTestId("panel_tab_browser").click();
}

/** Abre el navegador si hace falta y va a `path` escribiendo la dirección. */
async function visit(page: Page, path: string): Promise<void> {
  const url = page.getByTestId("browser_url");
  await expect(url.or(page.getByTestId("browser_start"))).toBeVisible({ timeout: 15_000 });
  if (await page.getByTestId("browser_start").isVisible()) await page.getByTestId("browser_start").click();
  await expect(url).toBeVisible({ timeout: 20_000 });
  await url.fill(site.url + path);
  await url.press("Enter");
  await expect(url).toHaveValue(site.url + path);
  await expect.poll(() => site.last().path).toBe(path);
  await expect(page.getByText("Loading page…")).toHaveCount(0, { timeout: 15_000 });
}

/** Color del fotograma en un punto de la página. */
const pixel = (page: Page, x: number, y: number) =>
  screen(page).evaluate((c: HTMLCanvasElement, p) => [...c.getContext("2d")!.getImageData(p.x, p.y, 1, 1).data.slice(0, 3)], { x, y });

test("no browser: says so, entering the tab does not start Chromium, and the button does", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (m) => m.text().includes("Content Security Policy") && blocked.push(m.text()));
  await openTab(page, PHONE);
  await expect(page.getByTestId("browser_off")).toHaveText("No browser open for this project.");
  expect(chromiums(hub)).toBe(0);
  expect(await page.getByRole("tab").allTextContents()).toEqual(["Agent", "Terminal", "Changes", "Environment", "Browser"]);
  await page.getByTestId("browser_start").click();
  await expect(page.getByTestId("browser_url")).toBeVisible({ timeout: 20_000 });
  await visit(page, "/");
  // Se ve la página de verdad: su cabecera es azul, y mide lo que la vista.
  await expect.poll(async () => { const [r, , b] = await pixel(page, 5, 5); return r! < 80 && b! > 130; }).toBe(true);
  const box = (await screen(page).boundingBox())!;
  expect(site.last().width).toBe(Math.floor(box.width));
  expect(blocked).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
});

test("mouse and keys: click, hover, typing, shortcuts, wheel; Escape does not close the sheet", async ({ page }) => {
  await openTab(page, PHONE);
  await visit(page, "/");
  await screen(page).hover({ position: { x: 100, y: 100 } });
  await expect.poll(() => site.last().hover).toBe(true);
  await screen(page).click({ position: { x: 100, y: 100 } });
  await expect.poll(() => site.last().clicks).toBe(1);
  await screen(page).click({ position: { x: 100, y: 168 } });
  await page.keyboard.type("buy milkk ");
  // Playwright no tiene tecla para la ñ: el evento de un teclado español.
  await screen(page).dispatchEvent("keydown", { key: "ñ" });
  await page.keyboard.type("@");
  await expect.poll(() => site.last().text).toBe("buy milkk ñ@");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Backspace");
  await expect.poll(() => site.last().text).toBe("buy milk");
  await page.keyboard.press("Control+a");
  await page.keyboard.type("tea");
  await page.keyboard.press("Enter");
  await expect.poll(() => site.last().sent).toBe("tea");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("agent_panel_sheet")).toBeVisible();
  await page.mouse.wheel(0, 300);
  await expect.poll(() => site.last().scroll).toBe(300);
  await page.mouse.wheel(0, -100);
  await expect.poll(() => site.last().scroll).toBe(200);
  // Mayús+Tab es la salida con teclado.
  await page.keyboard.press("Shift+Tab");
  await expect(screen(page)).not.toBeFocused();
});

test("address bar: history, a draft the agent cannot overwrite, and a bad address", async ({ page }) => {
  await openTab(page, PHONE);
  await visit(page, "/");
  await visit(page, "/about");
  const url = page.getByTestId("browser_url");
  await page.getByTestId("browser_back").click();
  await expect(url).toHaveValue(`${site.url}/`);
  await page.getByTestId("browser_forward").click();
  await expect(url).toHaveValue(`${site.url}/about`);
  await url.fill("half typed");
  await ask(hub, "browser.navigate", { projectDir: project, url: `${site.url}/still` });
  await expect(screen(page)).toHaveAttribute("aria-label", "Live page: To-do");
  await expect(url).toHaveValue("half typed");
  await url.press("Enter");
  await expect(page.getByTestId("browser_error")).toHaveText("That isn't a web address.");
  await expect(url).toHaveValue("half typed");
  await url.fill(`${site.url}/about`);
  await url.press("Enter");
  await expect(page.getByTestId("browser_error")).toHaveCount(0);
  await expect(url).toHaveValue(`${site.url}/about`);
});

/** Deja la barra con una dirección imposible y su error. */
async function badAddress(page: Page): Promise<void> {
  const url = page.getByTestId("browser_url");
  await url.fill("half typed");
  await url.press("Enter");
  await expect(page.getByTestId("browser_error")).toBeVisible();
  await expect(url).toHaveValue("half typed");
}

test("after a bad address, the bar follows the page again: Back, Reload, a link, the agent", async ({ page }) => {
  await openTab(page, PHONE);
  await visit(page, "/");
  await visit(page, "/about");
  const moves: Array<[string, () => Promise<unknown>]> = [
    ["/", () => page.getByTestId("browser_back").click()],
    ["/", () => page.getByTestId("browser_reload").click()],
    ["/about", () => screen(page).click({ position: { x: 60, y: 30 } })], // el título de la cabecera es un enlace
    ["/still", () => ask(hub, "browser.navigate", { projectDir: project, url: `${site.url}/still` })],
  ];
  for (const [path, move] of moves) {
    await badAddress(page);
    await move();
    await expect(page.getByTestId("browser_url")).toHaveValue(site.url + path);
    await expect(page.getByTestId("browser_error")).toHaveCount(0);
  }
});

test("nobody looking: frames stop on tab change, close and background, and come back", async ({ page }) => {
  const net = await routeBrowser(page);
  await openTab(page, PHONE);
  await visit(page, "/");
  const flowing = async () => { const n = net.frames(); await expect.poll(net.frames).toBeGreaterThan(n + 3); };
  const quiet = async () => {
    await page.waitForTimeout(600); // lo que ya venía de camino
    const n = net.frames();
    await page.waitForTimeout(1_500); // a ~10 fotogramas por segundo serían 15
    expect(net.frames()).toBe(n);
  };
  await flowing();
  await page.getByTestId("panel_tab_changes").click();
  await quiet();
  await page.getByTestId("panel_tab_browser").click();
  await flowing();
  await page.getByTestId("kit_sheet_close").click();
  await quiet();
  await page.getByTestId("open_agent_btn").click();
  await page.getByTestId("panel_tab_browser").click();
  await flowing();
  const background = (v: boolean) => page.evaluate((hidden) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
    document.dispatchEvent(new Event("visibilitychange"));
  }, v);
  await background(true);
  await quiet();
  await background(false);
  await flowing();
});

test("a still page is painted again after leaving, and after a reload", async ({ page }) => {
  await openTab(page, PHONE);
  await visit(page, "/about");
  const blue = async () => { const [r, , b] = await pixel(page, 5, 5); return r! < 80 && b! > 130; };
  await expect.poll(blue).toBe(true);
  for (const leave of [
    () => page.getByTestId("panel_tab_agent").click(),
    async () => { await page.reload(); await page.getByTestId("open_agent_btn").click(); },
  ]) {
    await leave();
    await page.getByTestId("panel_tab_browser").click();
    await expect.poll(blue, { timeout: 10_000 }).toBe(true);
  }
});

test("hub unreachable: notice over the last frame, clicks are dropped, and it recovers", async ({ page }) => {
  const net = await routeBrowser(page);
  await openTab(page, PHONE);
  await visit(page, "/");
  await expect.poll(() => site.last().clicks).toBe(0);
  net.down(true);
  const notice = page.getByTestId("browser_notice");
  await expect(notice).toContainText("Can't reach the hub");
  await screen(page).click({ position: { x: 100, y: 100 } });
  net.down(false);
  await page.getByTestId("browser_retry").click();
  await expect(notice).toHaveCount(0);
  const n = net.frames();
  await expect.poll(net.frames).toBeGreaterThan(n);
  expect(site.last().clicks).toBe(0);
  await screen(page).click({ position: { x: 100, y: 100 } });
  await expect.poll(() => site.last().clicks).toBe(1);
});

test("page tabs: a page the agent opens comes to the front, and you can go back", async ({ page }) => {
  await openTab(page, DESKTOP);
  await visit(page, "/");
  await expect(page.getByTestId("browser_tabs")).toHaveCount(0);
  await openPage(hub, `${site.url}/about`);
  const tabs = page.getByTestId("browser_tabs").getByRole("tab");
  await expect(tabs).toHaveCount(2);
  await expect(tabs.filter({ hasText: "About" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("browser_url")).toHaveValue(`${site.url}/about`);
  await tabs.filter({ hasText: "To-do" }).click();
  await expect(page.getByTestId("browser_url")).toHaveValue(`${site.url}/`);
  await screen(page).click({ position: { x: 100, y: 100 } });
  await expect.poll(() => site.last().clicks).toBe(1);
});

test("artifact viewer: Open in browser shows it in the shared browser of your latest chat", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto(`${hub.httpUrl}/gallery/view?project=${encodeURIComponent(project)}&name=demo&token=${hub.token}&theme=light`);
  const btn = page.getByTestId("artifact_open_in_browser");
  await expect(btn).toHaveAttribute("aria-label", "Open in browser");
  await btn.click();
  await expect(page).toHaveURL(/\/session\/s-panel$/);
  await expect(page.getByTestId("panel_tab_browser")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("browser_url")).toHaveValue(/\/artifacts\/.*\/index\.html$/, { timeout: 20_000 });
});

test("Chromium dies: the reason and Open browser, which brings it back", async ({ page }) => {
  await openTab(page, PHONE);
  await visit(page, "/");
  // Un error anterior no tapa el motivo de la caída, ni vuelve al abrirlo otra vez.
  await badAddress(page);
  killChromium(hub);
  await expect(page.getByTestId("browser_off")).toHaveText("Chromium exited.");
  await page.getByTestId("browser_start").click();
  await expect(screen(page)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("browser_error")).toHaveCount(0);
});

test.describe("touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: PHONE });
  test("tap clicks, drag scrolls without clicking, and text goes through the field", async ({ page }) => {
    await openTab(page, PHONE);
    await visit(page, "/");
    const box = (await screen(page).boundingBox())!;
    await page.touchscreen.tap(box.x + 100, box.y + 100);
    await expect.poll(() => site.last().clicks).toBe(1);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: box.x + 100, y: box.y + y }] });
    await touch("touchStart", 300);
    for (let y = 290; y >= 100; y -= 10) await touch("touchMove", y);
    await touch("touchEnd");
    // La página sigue al dedo: 200 px hacia arriba.
    await expect.poll(() => site.last().scroll).toBe(200);
    expect(site.last().clicks).toBe(1);
    await touch("touchStart", 100);
    for (let y = 110; y <= 320; y += 10) await touch("touchMove", y);
    await touch("touchEnd");
    await expect.poll(() => site.last().scroll).toBe(0);
    await page.touchscreen.tap(box.x + 100, box.y + 168);
    const field = page.getByTestId("browser_type");
    await field.fill("oat ");
    await page.getByTestId("browser_type_send").click();
    await expect.poll(() => site.last().text).toBe("oat ");
    expect(site.last().sent).toBe("");
    await field.fill("milk");
    await field.press("Enter");
    await expect.poll(() => site.last().sent).toBe("oat milk");
    await expect(field).toHaveValue("");
  });
});

test("Chromium not installed: the reason, in the tab and in the viewer", async ({ page }) => {
  const bare = await startComposeHub({ env: { POTION_CHROMIUM: "/nonexistent/chromium" } });
  try {
    const dir = seedPanel(bare.home);
    await page.setViewportSize(PHONE);
    await page.goto(`${bare.httpUrl}/session/s-panel?token=${bare.token}&theme=dark`);
    await page.getByTestId("open_agent_btn").click();
    await page.getByTestId("panel_tab_browser").click();
    await page.getByTestId("browser_start").click();
    await expect(page.getByTestId("browser_off")).toContainText("/nonexistent/chromium");
    await expect(page.getByTestId("browser_start")).toBeEnabled();
    await page.goto(`${bare.httpUrl}/gallery/view?project=${encodeURIComponent(dir)}&name=demo`);
    await page.getByTestId("artifact_open_in_browser").click();
    await expect(page.getByTestId("artifact_browser_error")).toContainText("Couldn't open it in the browser.");
  } finally {
    bare.stop();
  }
});
