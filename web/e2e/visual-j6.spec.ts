// J6 (tarjeta d6146314, artifacts.md): galería y visor de artefactos contra el
// hub de compose-hub.ts, con los mismos dos artefactos que la captura de Compose
// (docs/evidence/browser/android-3-galeria.png): «Hola» v4 y «Demo» v2, los dos
// con vista previa. La galería sale en docs/visual/web/artifacts-*.png con
// POTION_VISUAL_UPDATE=1 (si no, .potion/runs/j1-visual/); el resto, en la
// carpeta de la tarjeta.
import { expect, test } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEVICES, OUT_DIR, startComposeHub, type ComposeHub } from "./visual/compose-hub.ts";

const RUN = new URL("../../.potion/runs/d6146314-16fb-49e9-a080-16ddbae0fb4c/", import.meta.url).pathname;
const MIN = 60_000;
const HOLA = (v: number) =>
  `<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#fff1d6;font-family:sans-serif"><div data-v="${v}" style="background:#fff;padding:24px 36px;border-radius:10px;box-shadow:0 2px 8px #0002;color:#5b2a6e;font-size:22px">Hola desde Kai · v${v}</div></body>`;
const DEMO = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#e4edf4;font-family:sans-serif;text-align:center"><h1>Artefacto de Potion · v2</h1><p id="r" style="margin-top:30vh"></p><script>document.getElementById("r").textContent = "fetch al hub: " + typeof fetch</script></body>`;

let hub: ComposeHub;
let project: string;

function writeArtifact(name: string, title: string, versions: Array<{ html: string; at: number }>): void {
  const dir = join(project, ".potion/artifacts", name);
  versions.forEach((v, i) => {
    mkdirSync(join(dir, `v${i + 1}`), { recursive: true });
    writeFileSync(join(dir, `v${i + 1}`, "index.html"), v.html);
  });
  const manifest = { name, title, entry: "index.html", latest: versions.length, versions: versions.map((v, i) => ({ version: i + 1, createdAt: v.at, sessionId: "s-art" })) };
  writeFileSync(join(dir, "artifact.json"), JSON.stringify(manifest, null, 2));
}

test.beforeAll(async ({ browser }) => {
  // Sin Chromium el hub no hace vistas previas nuevas: las de la siembra mandan, la
  // v5 publicada en vivo se queda en «No preview yet» y nada depende de la máquina.
  const chromium = process.env.POTION_CHROMIUM;
  process.env.POTION_CHROMIUM = "/nonexistent/chromium";
  hub = await startComposeHub();
  if (chromium === undefined) delete process.env.POTION_CHROMIUM;
  else process.env.POTION_CHROMIUM = chromium;
  project = mkdtempSync(join(tmpdir(), "potion-artifacts-"));
  const now = Date.now();
  writeArtifact("hola", "Hola", [1, 2, 3, 4].map((v) => ({ html: HOLA(v), at: now - (31 + (4 - v) * 10) * MIN })));
  writeArtifact("demo", "Demo", [1, 2].map(() => ({ html: DEMO, at: now - 120 * MIN })));
  // Vistas previas ya hechas (las que haría el hub con Chromium a 960×600).
  const shot = await browser.newPage({ viewport: { width: 960, height: 600 } });
  for (const [name, v, html] of [["hola", 4, HOLA(4)], ["demo", 2, DEMO]] as const) {
    await shot.setContent(html);
    mkdirSync(join(project, `.potion/artifacts/${name}/thumbs`), { recursive: true });
    await shot.screenshot({ path: join(project, `.potion/artifacts/${name}/thumbs/v${v}.png`) });
  }
  await shot.close();
  // Una sesión de Kai en ese proyecto: la galería lista los proyectos de tus sesiones.
  const sql = `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES ('s-art', 'kai', 'persona', 'claude', NULL, '${project}', '${project}', 'you', 'Publicar demo', 'stopped', NULL, NULL, 'haiku', NULL, 'default', ${now - 200 * MIN}, ${now - 120 * MIN}, 0);`;
  const res = spawnSync("sqlite3", [join(hub.home, "hub.sqlite"), sql], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`sqlite: ${res.stderr}`);
  mkdirSync(RUN, { recursive: true });
});
test.afterAll(() => {
  hub?.stop();
  if (project) rmSync(project, { recursive: true, force: true });
});

/** artifact.publish por el WS del hub, como la herramienta del agente (hello antes). */
async function publishAsAgent(name: string, entry: string): Promise<string> {
  const ws = new WebSocket(`${hub.httpUrl.replace("http", "ws")}/ws`);
  await new Promise((ok) => ws.addEventListener("open", ok, { once: true }));
  const reply = (id: string) =>
    new Promise<string>((ok) => ws.addEventListener("message", (m) => String(m.data).includes(`"replyTo":"${id}"`) && ok(String(m.data))));
  const welcome = new Promise((ok) => ws.addEventListener("message", (m) => String(m.data).includes('"welcome"') && ok(null)));
  ws.send(JSON.stringify({ id: "h-1", type: "hello", payload: { token: hub.token, client: "desktop" } }));
  await welcome;
  const res = reply("pub-1");
  ws.send(JSON.stringify({ id: "pub-1", type: "artifact.publish", payload: { projectDir: project, name, entry, assets: [] } }));
  const out = await res;
  ws.close();
  return out;
}

const open = (path: string, theme: string) => `${hub.httpUrl}${path}${path.includes("?") ? "&" : "?"}token=${hub.token}&theme=${theme}`;

for (const theme of ["light", "dark"] as const) {
  for (const device of ["phone", "tablet"] as const) {
    test.describe(`artifacts ${theme} ${device}`, () => {
      test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });
      test(`home button, gallery and viewer (${theme}, ${device})`, async ({ page }) => {
        const d = DEVICES[device];
        await page.setViewportSize({ width: d.width, height: d.height });
        // 1. Portada: el botón entre la lupa y «+»; al buscar se esconde.
        await page.goto(open("/", theme));
        const btn = page.getByTestId("home_artifacts");
        await expect(btn).toBeVisible({ timeout: 15_000 });
        await expect(btn).toHaveAttribute("aria-label", "Artifacts");
        const [s, a, p] = await Promise.all(["home_search", "home_artifacts", "home_new"].map((id) => page.getByTestId(id).boundingBox()));
        expect(s!.x < a!.x && a!.x < p!.x).toBe(true);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${RUN}home-artifacts-${theme}-${device}.png` });
        await page.getByTestId("home_search").click();
        await expect(btn).toHaveCount(0);
        await page.getByTestId("home_search_close").click();
        // 2. Galería.
        await page.getByTestId("home_artifacts").click();
        await expect(page).toHaveURL(/\/gallery$/);
        const hola = page.getByTestId(`artifact_card:${project.split("/").pop()}/hola`);
        const demo = page.getByTestId(`artifact_card:${project.split("/").pop()}/demo`);
        await expect(hola).toBeVisible({ timeout: 15_000 });
        await expect(page.getByTestId("screen_header")).toContainText("Artifacts");
        await expect(page.getByText("Web pages your agents published")).toBeVisible();
        await expect(hola).toContainText("Hola");
        await expect(hola).toContainText(/v4 · potion-artifacts-\w+ · 31 min ago/);
        await expect(hola.locator("img")).toBeVisible();
        await expect(demo.locator("img")).toBeVisible();
        await expect(demo).toContainText(/v2 · .* · 2 h ago/);
        // La más nueva primero; una columna en el teléfono, dos en la tableta.
        const cards = page.locator('[data-testid^="artifact_card:"]');
        expect(await cards.evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")!.split("/").pop()))).toEqual(["hola", "demo"]);
        const [hb, db] = await Promise.all([hola.boundingBox(), demo.boundingBox()]);
        expect(device === "phone" ? hb!.y < db!.y : hb!.y === db!.y && hb!.x < db!.x).toBe(true);
        await expect(page.locator("main select, main a[href]")).toHaveCount(0); // sin controles nativos ni enlaces de texto
        await page.evaluate(() => document.fonts.ready);
        mkdirSync(OUT_DIR, { recursive: true });
        await page.screenshot({ path: join(OUT_DIR, `artifacts-${theme}-${device}.png`) });
        // 3. Visor: iframe aislado con la v4; atrás vuelve a la galería.
        await hola.click();
        await expect(page.getByTestId("screen_header")).toContainText("Hola · v4");
        const frame = page.getByTestId("artifact_screen");
        await expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-forms allow-modals allow-popups");
        await expect(page.frameLocator('[data-testid="artifact_screen"]').getByText("Hola desde Kai · v4")).toBeVisible({ timeout: 15_000 });
        await page.screenshot({ path: `${RUN}artifact-viewer-${theme}-${device}.png` });
        await page.getByTestId("screen_back").click();
        await expect(page).toHaveURL(/\/gallery$/);
      });
    });
  }
}

test.describe("live and edge states", () => {
  test.use({ deviceScaleFactor: 2, reducedMotion: "reduce" });

  test("a new version reaches the open viewer and the gallery", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(open("/gallery/view?project=" + encodeURIComponent(project) + "&name=hola", "light"));
    await expect(page.frameLocator('[data-testid="artifact_screen"]').getByText("Hola desde Kai · v4")).toBeVisible({ timeout: 15_000 });
    // Publica la v5 como lo haría un agente (artifact.publish por el WS del hub).
    mkdirSync(join(project, "web"), { recursive: true });
    writeFileSync(join(project, "web/index.html"), HOLA(5));
    const r = await publishAsAgent("hola", "web/index.html");
    expect(r).toContain('"latest":5');
    await expect(page.getByTestId("screen_header")).toContainText("Hola · v5", { timeout: 15_000 });
    await expect(page.frameLocator('[data-testid="artifact_screen"]').getByText("Hola desde Kai · v5")).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: `${RUN}artifact-viewer-v5-light-phone.png` });
    await page.getByTestId("screen_back").click();
    const hola = page.getByTestId(`artifact_card:${project.split("/").pop()}/hola`);
    await expect(hola).toContainText("v5");
    // Sin vista previa de la v5 (hub sin Chromium) se queda la de la v4, como Compose.
    await expect(hola.locator("img")).toBeVisible();
    // Recién cargada, la galería ya no tiene la v4 a mano: «No preview yet».
    await page.reload();
    await expect(hola).toContainText("No preview yet", { timeout: 15_000 });
    await page.screenshot({ path: `${RUN}artifacts-no-preview-light-phone.png` });
  });

  test("the page inside the viewer cannot reach the hub", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(open("/gallery/view?project=" + encodeURIComponent(project) + "&name=demo", "dark"));
    const f = page.frameLocator('[data-testid="artifact_screen"]');
    await expect(f.getByText("Artefacto de Potion · v2")).toBeVisible({ timeout: 15_000 });
    // Origen opaco: ni el token de la web ni su almacenamiento.
    const origin = await page.frames().find((x) => x.url().includes("/artifacts/"))!.evaluate(() => {
      try {
        return `${window.origin}|${String(window.localStorage)}`;
      } catch (e) {
        return `${window.origin}|blocked`;
      }
    });
    expect(origin).toBe("null|blocked");
    await page.screenshot({ path: `${RUN}artifact-viewer-demo-dark-phone.png` });
  });

  test("unknown artifact, desktop sidebar and empty gallery", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(open("/gallery/view?project=" + encodeURIComponent(project) + "&name=nope", "light"));
    await expect(page.getByTestId("artifact_opening")).toHaveText("Artifact not found.", { timeout: 15_000 });
    await page.getByTestId("nav_artifacts").click();
    await expect(page.getByTestId("nav_artifacts")).toHaveClass(/sidebar__item--active/);
    await expect(page.getByTestId("artifacts_grid")).toBeVisible();
    await expect(page.getByTestId("screen_back")).toBeHidden(); // en escritorio navega la barra lateral
    await page.screenshot({ path: `${RUN}artifacts-light-desktop.png` });
    // Sin artefactos: el estado vacío.
    rmSync(join(project, ".potion/artifacts"), { recursive: true, force: true });
    await page.reload();
    await expect(page.getByTestId("artifacts_empty")).toContainText("No artifacts yet", { timeout: 15_000 });
    await expect(page.getByTestId("artifacts_empty")).toContainText("Agents publish web pages with artifact_publish. They show up here.");
    await page.screenshot({ path: `${RUN}artifacts-empty-light-desktop.png` });
  });
});
