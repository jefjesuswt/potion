import { afterEach, describe, expect, test } from "bun:test";
import { dirname } from "node:path";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startTestHub } from "./fakes/fixtures.ts";

const INDEX = "<!doctype html><html><body><div id=\"root\"></div></body></html>";

/** Un `web/dist` de mentira con `index.html` y los ficheros que se pidan. */
function dist(files: Record<string, string> = {}): string {
  const d = mkdtempSync(join(tmpdir(), "potion-webdist-"));
  writeFileSync(join(d, "index.html"), INDEX);
  for (const [name, content] of Object.entries(files)) {
    const p = join(d, name);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, content);
  }
  return d;
}

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

const base = () => `http://${current!.hub.server.hostname}:${current!.hub.server.port}`;
const CSP = "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'";

describe("el hub sirve web/dist (docs/web-migration.md §1.2)", () => {
  test("GET / sirve index.html con CSP y sin caché", async () => {
    current = await startTestHub({ webDir: dist() });
    const r = await fetch(`${base()}/`);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('<div id="root">');
    expect(r.headers.get("content-type")).toContain("text/html");
    expect(r.headers.get("cache-control")).toContain("no-cache");
    expect(r.headers.get("content-security-policy")).toBe(CSP);
  });

  test("SPA fallback: /board/xyz sirve index.html; /ws y /health intactos", async () => {
    current = await startTestHub({ webDir: dist() });
    const r = await fetch(`${base()}/board/xyz`);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('<div id="root">');
    // /ws es solo WebSocket: por HTTP no lo traga la web (404, no index).
    expect((await fetch(`${base()}/ws`)).status).toBe(404);
    expect(await (await fetch(`${base()}/health`)).text()).toBe("ok");
  });

  test("/assets/* con hash: content-type y caché immutable; lo que falta es 404", async () => {
    current = await startTestHub({ webDir: dist({ "assets/app-abc123.js": "console.log(1);" }) });
    const r = await fetch(`${base()}/assets/app-abc123.js`);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("javascript");
    expect(r.headers.get("cache-control")).toContain("immutable");
    expect(r.headers.get("content-security-policy")).toBe(CSP);
    expect((await fetch(`${base()}/assets/no-existe.js`)).status).toBe(404);
  });

  test("sin dist: 503 claro y el resto del hub sigue vivo", async () => {
    current = await startTestHub({ webDir: join(tmpdir(), "potion-webdist-no-existe") });
    const r = await fetch(`${base()}/`);
    expect(r.status).toBe(503);
    expect(await r.text()).toContain("bun run build");
    expect((await fetch(`${base()}/board/xyz`)).status).toBe(503);
    // El WS y las rutas API no dependen de la web.
    expect(await (await fetch(`${base()}/health`)).text()).toBe("ok");
    const bad = await fetch(`${base()}/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: "000000" }),
    });
    expect(bad.status).toBe(401);
  });

  test("métodos no GET sobre rutas web: 404", async () => {
    current = await startTestHub({ webDir: dist() });
    expect((await fetch(`${base()}/`, { method: "POST" })).status).toBe(404);
    expect((await fetch(`${base()}/board/xyz`, { method: "POST" })).status).toBe(404);
  });

  test("dev: POTION_WEB_DEV proxy a Vite en vez de leer dist", async () => {
    const vite = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("vite-dev") });
    try {
      current = await startTestHub({ webDir: join(tmpdir(), "potion-webdist-no-existe"), webDev: true, webDevPort: vite.port });
      const r = await fetch(`${base()}/`);
      expect(r.status).toBe(200);
      expect(await r.text()).toBe("vite-dev");
    } finally {
      await vite.stop(true);
    }
  });
});
