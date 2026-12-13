import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HubTool } from "../src/runtime/agent-runtime.ts";
import { ARTIFACT_CSP, ArtifactLinks } from "../src/artifacts/artifact-links.ts";
import { ARTIFACT_VIEWER } from "../src/protocol/index.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

/** Hub con Kai (worker) en marcha y una página con su script en el proyecto. */
async function withPage(html = "<h1>Hola</h1><script src=\"app.js\"></script>") {
  const t = (current = await startTestHub());
  mkdirSync(join(t.projectDir, "web"), { recursive: true });
  writeFileSync(join(t.projectDir, "web", "index.html"), html);
  writeFileSync(join(t.projectDir, "web", "app.js"), "console.log(1)");
  await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir });
  const tool = t.runtime.last.spec.hubTools!.find((h: HubTool) => h.name === "artifact_publish")!;
  const publish = async (args: Record<string, unknown>) => {
    const r = await tool.run(args);
    return r.isError ? { error: r.text } : (JSON.parse(r.text) as { name: string; version: number; url: string });
  };
  return { t, publish, base: `http://127.0.0.1:${t.hub.server.port}` };
}

describe("artefactos (0042)", () => {
  test("artifact_publish copia la entrada y sus recursos a una versión nueva y avisa con artifact.changed", async () => {
    const { t, publish } = await withPage();
    const changed = t.client.waitFor("artifact.changed", (a) => a.name === "demo");
    const r = await publish({ name: "demo", title: "Demo", entry: "web/index.html", assets: ["app.js"] });
    expect(r).toMatchObject({ name: "demo", version: 1 });
    expect(existsSync(join(t.projectDir, ".potion/artifacts/demo/v1/index.html"))).toBe(true);
    expect(existsSync(join(t.projectDir, ".potion/artifacts/demo/v1/app.js"))).toBe(true);
    const a = await changed;
    expect(a).toMatchObject({ projectDir: t.projectDir, title: "Demo", entry: "index.html", latest: 1 });
    expect(a.versions[0]!.sessionId).toEqual(expect.any(String)); // la sesión que lo publicó

    expect(await publish({ name: "demo", entry: "web/index.html" })).toMatchObject({ version: 2 });
    const list = (await t.client.request("artifacts.list", { projectDir: t.projectDir })) as { name: string; latest: number; title: string }[];
    expect(list).toEqual([expect.objectContaining({ name: "demo", latest: 2, title: "Demo" })]);
  });

  test("rutas fuera del proyecto o de la carpeta de la entrada, y nombres raros, se rechazan", async () => {
    const { publish } = await withPage();
    expect(await publish({ name: "demo", entry: "../../etc/passwd" })).toMatchObject({ error: expect.stringContaining("invalid_path") });
    expect(await publish({ name: "demo", entry: "web/index.html", assets: ["../README.md"] })).toMatchObject({ error: expect.stringContaining("invalid_path") });
    expect(await publish({ name: "Demo/../x", entry: "web/index.html" })).toMatchObject({ error: expect.anything() });
  });

  test("el enlace sirve la versión y sus recursos con CSP sandbox; firma mala, 403; salir de la carpeta, 404", async () => {
    const { t, publish, base } = await withPage();
    const r = (await publish({ name: "demo", entry: "web/index.html", assets: ["app.js"] })) as { url: string };
    expect(r.url.startsWith(`${base}/artifacts/`)).toBe(true);
    const page = await fetch(r.url);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("<h1>Hola</h1>");
    expect(page.headers.get("content-security-policy")).toBe(ARTIFACT_CSP);
    // Solo la web del hub (mismo origen) puede enmarcarla: el visor de la web (artifacts.md).
    expect(ARTIFACT_CSP).toContain("frame-ancestors 'self'");
    expect(ARTIFACT_CSP).not.toContain("allow-same-origin");
    expect(page.headers.get("content-type")).toContain("text/html");
    const js = await fetch(r.url.replace("index.html", "app.js"));
    expect(await js.text()).toBe("console.log(1)");
    expect((await fetch(r.url.replace(/\.([0-9a-f]{8})/, ".00000000"))).status).toBe(403);
    expect((await fetch(r.url.replace("index.html", "..%2F..%2F..%2Fsecret"))).status).toBe(404);
    expect(ArtifactLinks.parse(r.url)).toMatchObject({ name: "demo", version: 1 });
    // El mismo enlace, pedido por la app (WebView de Android): ruta relativa al hub.
    const { path } = (await t.client.request("artifact.link", { projectDir: t.projectDir, name: "demo" })) as { path: string };
    expect(path.startsWith("/artifacts/")).toBe(true);
    expect(await (await fetch(base + path)).text()).toContain("<h1>Hola</h1>");
  });

  test("artifact.open lo abre en el navegador del proyecto, y una versión nueva recarga esa pestaña", async () => {
    const { t, publish } = await withPage();
    await publish({ name: "demo", entry: "web/index.html" });
    await t.client.request("artifact.open", { projectDir: t.projectDir, name: "demo" });
    const first = t.browser.cdp.called("Page.navigate").at(-1)!.params.url as string;
    expect(ArtifactLinks.parse(first)).toMatchObject({ name: "demo", version: 1 });
    // El navegador informa que la pestaña muestra v1; al publicar v2 la lleva a v2.
    t.browser.cdp.emit("Target.targetInfoChanged", { targetInfo: { targetId: "T1", type: "page", url: first, title: "Demo" } });
    await publish({ name: "demo", entry: "web/index.html" });
    const deadline = Date.now() + 2_000;
    while (t.browser.cdp.called("Page.navigate").length < 2 && Date.now() < deadline) await Bun.sleep(10);
    expect(ArtifactLinks.parse(t.browser.cdp.called("Page.navigate").at(-1)!.params.url as string)).toMatchObject({ version: 2 });
  });

  test("artifact.view lo abre en el visor (un Chromium aparte del del proyecto) y también se recarga con la versión nueva", async () => {
    const { t, publish } = await withPage();
    await publish({ name: "demo", entry: "web/index.html" });
    const before = t.browser.launched.length;
    const view = (await t.client.request("artifact.view", { projectDir: t.projectDir, name: "demo" })) as { projectDir: string; running: boolean };
    expect(view).toMatchObject({ projectDir: ARTIFACT_VIEWER, running: true });
    expect(t.browser.launched.length).toBe(before + 1); // su propio perfil: no es el navegador del agente
    const first = t.browser.cdp.called("Page.navigate").at(-1)!.params.url as string;
    expect(ArtifactLinks.parse(first)).toMatchObject({ name: "demo", version: 1 });
    t.browser.cdp.emit("Target.targetInfoChanged", { targetInfo: { targetId: "T1", type: "page", url: first, title: "Demo" } });
    await publish({ name: "demo", entry: "web/index.html" });
    const deadline = Date.now() + 2_000;
    while (!t.browser.cdp.called("Page.navigate").some((c) => ArtifactLinks.parse(c.params.url as string)?.version === 2) && Date.now() < deadline) await Bun.sleep(10);
    expect(t.browser.cdp.called("Page.navigate").some((c) => ArtifactLinks.parse(c.params.url as string)?.version === 2)).toBe(true);
  });

  test("la vista previa se hace al publicar, se guarda por versión y no se sirve con la página", async () => {
    const { t, publish } = await withPage();
    await publish({ name: "demo", entry: "web/index.html" });
    const thumb = (await t.client.request("artifact.thumbnail", { projectDir: t.projectDir, name: "demo" })) as { version: number; data: string };
    expect(thumb.version).toBe(1);
    expect(Buffer.from(thumb.data, "base64").subarray(1, 4).toString()).toBe("PNG");
    expect(existsSync(join(t.projectDir, ".potion/artifacts/demo/thumbs/v1.png"))).toBe(true);
    await t.client.request("artifact.thumbnail", { projectDir: t.projectDir, name: "demo" });
    expect(t.browser.shots.length).toBe(1); // en caché
    expect(ArtifactLinks.parse(t.browser.shots[0]!)).toMatchObject({ name: "demo", version: 1 });
  });

  test("un artefacto que no existe", async () => {
    const { t } = await withPage();
    expect(await rejectionOf(t.client.request("artifact.open", { projectDir: t.projectDir, name: "nada" }))).toMatchObject({ code: "not_found" });
  });
});
