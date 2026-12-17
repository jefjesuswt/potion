// Visor de evidencia (pipeline.md W9-W11) contra un hub real: cada clase de
// archivo, el error con reintento y las cuatro formas de cerrar.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { startComposeHub, type ComposeHub } from "./visual/compose-hub.ts";
import { routeAnswers } from "./visual/environment-seed.ts";
import { EVIDENCE_CARD, LOG_LINES, seedEvidence } from "./visual/evidence-seed.ts";

const PHONE = { width: 412, height: 915 };
const WIDE = { width: 1280, height: 800 };
let hub: ComposeHub;
let missing = "";
test.beforeAll(async () => {
  hub = await startComposeHub();
  missing = seedEvidence(hub.home).missing;
});
test.afterAll(() => hub?.stop());

const viewer = (page: Page): Locator => page.getByTestId("evidence_viewer");
const tile = (page: Page, name: string): Locator => page.getByTestId("ev_file_row").filter({ hasText: name });

async function openCard(page: Page, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(`${hub.httpUrl}/card/${EVIDENCE_CARD}?token=${hub.token}&theme=dark`);
  await expect(page.getByTestId("ev_file_row")).toHaveCount(6);
}

test("image: opens full screen on a phone, loads by itself, fits the width and zooms", async ({ page }) => {
  await openCard(page, PHONE);
  await tile(page, "home-dark-phone.png").click();
  await expect(viewer(page).getByTestId("kit_sheet_title")).toContainText("home-dark-phone.png");
  await expect(page.getByRole("button", { name: "Open", exact: true })).toHaveCount(0);
  const image = page.getByTestId("evidence_image");
  await expect(image).toBeVisible();
  expect(await viewer(page).getByRole("dialog").boundingBox()).toEqual({ x: 0, y: 0, ...PHONE });
  const fit = (await image.boundingBox())!.width;
  expect(fit).toBeLessThanOrEqual(PHONE.width);
  expect(fit).toBeGreaterThan(PHONE.width * 0.9);

  await page.getByTestId("evidence_zoom").click();
  await expect(page.getByTestId("evidence_zoom")).toHaveAccessibleName("Zoom out");
  expect((await image.boundingBox())!.width).toBeGreaterThanOrEqual(1080);
  // Ampliada se llega a los dos bordes.
  const scroller = page.getByTestId("evidence_image_scroll");
  const reach = await scroller.evaluate((e) => {
    const img = e.querySelector("img")!;
    e.scrollLeft = 0;
    const left = img.getBoundingClientRect().left - e.getBoundingClientRect().left;
    e.scrollLeft = e.scrollWidth;
    return { left, right: e.getBoundingClientRect().right - img.getBoundingClientRect().right };
  });
  expect(reach.left).toBeGreaterThanOrEqual(0);
  expect(reach.right).toBeGreaterThanOrEqual(0);
  await page.getByTestId("evidence_zoom").click();
  expect((await image.boundingBox())!.width).toBe(fit);

  // Tocar la imagen amplía justo ese punto.
  const box = (await image.boundingBox())!;
  const at = { x: box.x + box.width * 0.75, y: box.y + box.height * 0.5 };
  await page.mouse.click(at.x, at.y);
  await expect(page.getByTestId("evidence_zoom")).toHaveAccessibleName("Zoom out");
  const big = (await image.boundingBox())!;
  expect((at.x - big.x) / big.width).toBeCloseTo(0.75, 1);
  expect((at.y - big.y) / big.height).toBeCloseTo(0.5, 1);
});

test("log: whole text with its own scroll; the page behind stays put", async ({ page }) => {
  await openCard(page, PHONE);
  await tile(page, "gates-passed.log").click();
  const text = page.getByTestId("evidence_text_scroll");
  await expect(text).toContainText(`case ${LOG_LINES} `);
  await expect(page.getByTestId("evidence_truncated")).toHaveCount(0);
  const before = await page.evaluate(() => window.scrollY);
  await text.hover();
  await page.mouse.wheel(0, 100_000);
  await expect.poll(() => text.evaluate((e) => e.scrollTop + e.clientHeight >= e.scrollHeight - 2)).toBe(true);
  await page.mouse.wheel(0, 2_000);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

test("very long log: says it is cut", async ({ page }) => {
  await openCard(page, PHONE);
  await tile(page, "full-output.log").click();
  await expect(page.getByTestId("evidence_truncated")).toContainText("Showing the first 200,000 characters.");
  expect((await page.getByTestId("evidence_text_scroll").textContent())!.length).toBe(200_000);
});

test("video: plays with its controls", async ({ page }) => {
  await openCard(page, WIDE);
  await tile(page, "login-flow.webm").click();
  const video = page.getByTestId("evidence_video");
  await expect(video).toBeVisible();
  await expect(video).toHaveAttribute("controls", "");
  await video.evaluate((v: HTMLVideoElement) => ((v.muted = true), v.play()));
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.2);
});

test("other file: a single Download button that saves it", async ({ page }) => {
  await openCard(page, PHONE);
  await tile(page, "playwright-trace.zip").click();
  const link = page.getByTestId("evidence_download");
  await expect(link).toHaveText("Download");
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  expect(download.suggestedFilename()).toBe("playwright-trace.zip");
  expect(readFileSync(await download.path()).subarray(0, 2).toString()).toBe("PK");
});

test("loading, then error with the reason; Try again works once the file is there", async ({ page }) => {
  rmSync(missing, { force: true });
  const rules = await routeAnswers(page);
  await openCard(page, PHONE);
  rules.set("evidence.link", "hold");
  await tile(page, "gates-passed.log").click();
  await expect(page.getByTestId("evidence_loading")).toBeVisible();
  await page.keyboard.press("Escape");
  rules.clear();
  await tile(page, "gates-failed.log").click();
  const error = page.getByTestId("evidence_error");
  await expect(error).toContainText("Couldn't open this file");
  await expect(error).toContainText("not found");
  writeFileSync(missing, "1 fail, 37 pass\n");
  await page.getByTestId("evidence_retry").click();
  await expect(page.getByTestId("evidence_text_scroll")).toHaveText(/1 fail, 37 pass/);
  await expect(error).toHaveCount(0);
});

test("an HTTP error is an error, not the contents; same for a broken image", async ({ page }) => {
  await openCard(page, PHONE);
  await page.route(/\/evidence\?/, (r) => r.fulfill({ status: 410, body: "Link expired." }));
  await tile(page, "gates-passed.log").click();
  await expect(page.getByTestId("evidence_error")).toContainText("Link expired.");
  await expect(page.getByTestId("evidence_text_scroll")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await tile(page, "home-dark-phone.png").click();
  await expect(page.getByTestId("evidence_error")).toBeVisible();
  await page.unroute(/\/evidence\?/);
  await page.getByTestId("evidence_retry").click();
  await expect(page.getByTestId("evidence_image")).toBeVisible();
});

const CLOSE: Array<[string, (page: Page) => Promise<unknown>]> = [
  ["✕", (p) => viewer(p).getByTestId("kit_sheet_close").click()],
  ["Escape", (p) => p.keyboard.press("Escape")],
  ["tapping outside", (p) => p.mouse.click(8, 400)],
  ["the back button", (p) => p.goBack()],
];
for (const [name, close] of CLOSE) {
  test(`closes with ${name}: same card, same scroll, focus back on the file`, async ({ page }) => {
    await openCard(page, { width: 800, height: 700 });
    const row = tile(page, "gates-passed.log");
    await row.evaluate((e) => e.scrollIntoView({ block: "center" }));
    const scroll = await page.evaluate(() => window.scrollY);
    expect(scroll).toBeGreaterThan(0);
    const entries = await page.evaluate(() => history.length);
    await row.click();
    await expect(page.getByTestId("evidence_text_scroll")).toBeVisible();
    const dialog = (await viewer(page).getByRole("dialog").boundingBox())!;
    expect(Math.abs(dialog.x * 2 + dialog.width - 800)).toBeLessThanOrEqual(1);
    expect(dialog.x).toBeGreaterThan(8);
    await close(page);
    await expect(viewer(page)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/card/${EVIDENCE_CARD}`));
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await expect(row).toBeFocused();
    // Se puede volver a abrir y cerrar sin apilar historial.
    await row.click();
    await expect(viewer(page)).toBeVisible();
    await close(page);
    await expect(viewer(page)).toHaveCount(0);
    expect(await page.evaluate(() => history.length)).toBe(entries + 1);
  });
}

test("focus stays inside the viewer, both ways", async ({ page }) => {
  await openCard(page, WIDE);
  await tile(page, "home-dark-phone.png").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("evidence_image")).toBeVisible();
  const inside = () => viewer(page).evaluate((v) => v.contains(document.activeElement));
  expect(await inside()).toBe(true);
  const seen = new Set<string>();
  for (const key of [...Array<string>(6).fill("Tab"), ...Array<string>(6).fill("Shift+Tab")]) {
    await page.keyboard.press(key);
    expect(await inside()).toBe(true);
    seen.add(await page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? ""));
  }
  expect(seen).toContain("kit_sheet_close");
  expect(seen).toContain("evidence_zoom");
});

// Nada más abrir, el foco está en el panel, no en un botón: la primera tecla también cuenta.
for (const key of ["Shift+Tab", "Tab"]) {
  test(`${key} as the very first key stays inside; Enter never opens another file`, async ({ page }) => {
    await openCard(page, WIDE);
    await tile(page, "gates-passed.log").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("evidence_text_scroll")).toBeVisible();
    const entries = await page.evaluate(() => history.length);
    await page.keyboard.press(key);
    await expect(page.getByTestId(key === "Tab" ? "kit_sheet_close" : "evidence_text_scroll")).toBeFocused();
    if (key === "Shift+Tab") await page.keyboard.press("Enter");
    await expect(viewer(page).getByTestId("kit_sheet_title")).toContainText("gates-passed.log");
    expect(await page.evaluate(() => history.length)).toBe(entries);
  });
}

test("focus that lands outside comes back: after a click on the text, after Try again, or by script", async ({ page }) => {
  rmSync(missing, { force: true });
  await openCard(page, WIDE);
  await tile(page, "gates-failed.log").click();
  const inside = () => viewer(page).evaluate((v) => v.contains(document.activeElement));
  // Tocar el título enfoca el panel, como al abrir.
  await page.getByTestId("kit_sheet_title").click({ position: { x: 60, y: 20 } });
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByTestId("evidence_retry")).toBeFocused();
  // Al reintentar, el botón enfocado desaparece un momento.
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("evidence_retry")).toBeVisible();
  for (const key of ["Shift+Tab", "Shift+Tab", "Shift+Tab", "Tab"]) {
    await page.keyboard.press(key);
    expect(await inside()).toBe(true);
  }
  await tile(page, "gates-passed.log").evaluate((e: HTMLElement) => e.focus());
  expect(await inside()).toBe(true);
});
