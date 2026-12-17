import { afterEach, describe, expect, test } from "bun:test";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
const open: TestHub[] = [];
const start = async (opts?: Parameters<typeof startTestHub>[0]) => {
  const t = await startTestHub(opts);
  open.push(t);
  return t;
};
afterEach(async () => {
  for (const t of open.splice(0)) {
    t.client.close();
    await t.hub.close();
  }
});

const DIR = "/tmp/proyecto";

describe("navegador compartido (0042)", () => {
  test("browser.open arranca un Chromium por proyecto y lista sus pestañas", async () => {
    const t = await start();
    const s = await t.client.request("browser.open", { projectDir: DIR });
    expect(s).toEqual({ projectDir: DIR, running: true, tabs: [{ targetId: "T1", url: "about:blank", title: "" }], activeTargetId: "T1", error: null });
    await t.client.request("browser.open", { projectDir: DIR });
    expect(t.browser.launched.length).toBe(1);
    expect(await t.client.request("browser.open", { projectDir: "/otro", start: false })).toMatchObject({ running: false, tabs: [] });
  });

  test("watch: screencast de la pestaña activa al tamaño de la vista y los fotogramas llegan a la app", async () => {
    const t = await start();
    await t.client.request("browser.open", { projectDir: DIR });
    await t.client.request("browser.watch", { projectDir: DIR, width: 800, height: 600 });
    expect(t.browser.cdp.called("Emulation.setDeviceMetricsOverride")[0]!.params).toMatchObject({ width: 800, height: 600 });
    expect(t.browser.cdp.called("Page.startScreencast")[0]).toMatchObject({ sessionId: "S-T1", params: { format: "jpeg" } });
    const frame = t.client.waitFor("browser.frame", () => true);
    t.browser.cdp.emit("Page.screencastFrame", { data: "AAAA", sessionId: 7, metadata: { deviceWidth: 800, deviceHeight: 600 } }, "S-T1");
    expect(await frame).toEqual({ projectDir: DIR, targetId: "T1", data: "AAAA", width: 800, height: 600 });
    expect(t.browser.cdp.called("Page.screencastFrameAck")[0]!.params).toEqual({ sessionId: 7 });
    await t.client.request("browser.unwatch", { projectDir: DIR });
    expect(t.browser.cdp.called("Page.stopScreencast").length).toBe(1);
  });

  test("si la pestaña que se emite navega, el screencast se vuelve a pedir (Chromium lo corta al cambiar de proceso)", async () => {
    const t = await start();
    await t.client.request("browser.open", { projectDir: DIR });
    await t.client.request("browser.watch", { projectDir: DIR, width: 800, height: 600 });
    const changed = t.client.waitFor("browser.changed", (p) => p.tabs[0]?.url === "https://en.wikipedia.org/");
    t.browser.cdp.emit("Target.targetInfoChanged", { targetInfo: { targetId: "T1", type: "page", url: "https://en.wikipedia.org/", title: "Wikipedia" } });
    await changed;
    await Bun.sleep(10);
    expect(t.browser.cdp.called("Page.startScreencast").length).toBe(2);
    // Solo cambia el título: no hace falta.
    t.browser.cdp.emit("Target.targetInfoChanged", { targetInfo: { targetId: "T1", type: "page", url: "https://en.wikipedia.org/", title: "Wikipedia, la enciclopedia" } });
    await Bun.sleep(10);
    expect(t.browser.cdp.called("Page.startScreencast").length).toBe(2);
  });

  test("el título de la página llega al terminar de cargar (Chromium no avisa de él)", async () => {
    const t = await start();
    await t.client.request("browser.open", { projectDir: DIR });
    await t.client.request("browser.watch", { projectDir: DIR, width: 800, height: 600 });
    const url = "http://localhost:3000/";
    t.browser.cdp.emit("Target.targetInfoChanged", { targetInfo: { targetId: "T1", type: "page", url, title: "localhost:3000" } });
    t.browser.cdp.tabs = [{ targetId: "T1", type: "page", url, title: "To-do" }];
    const changed = t.client.waitFor("browser.changed", (p) => p.tabs[0]?.title === "To-do");
    t.browser.cdp.emit("Page.loadEventFired", {}, "S-T1");
    expect((await changed).tabs).toEqual([{ targetId: "T1", url, title: "To-do" }]);
  });

  test("una ráfaga de fotogramas llega recortada, y el último siempre llega", async () => {
    const t = await start();
    await t.client.request("browser.open", { projectDir: DIR });
    await t.client.request("browser.watch", { projectDir: DIR, width: 800, height: 600 });
    const got: string[] = [];
    t.client.onAny((m) => m.type === "browser.frame" && got.push((m.payload as { data: string }).data));
    for (let i = 0; i < 10; i++) t.browser.cdp.emit("Page.screencastFrame", { data: `F${i}`, sessionId: i, metadata: { deviceWidth: 800, deviceHeight: 600 } }, "S-T1");
    await Bun.sleep(200);
    expect(got.length).toBeLessThanOrEqual(2);
    expect(got.at(-1)).toBe("F9");
    expect(t.browser.cdp.called("Page.screencastFrameAck").length).toBe(10); // Chromium no se queda esperando
  });

  test("clic y teclas de la app llegan a la página por CDP", async () => {
    const t = await start();
    await t.client.request("browser.open", { projectDir: DIR });
    await t.client.request("browser.mouse", { projectDir: DIR, type: "mousePressed", x: 10, y: 20, button: "left", clickCount: 1 });
    expect(t.browser.cdp.called("Input.dispatchMouseEvent")[0]).toMatchObject({ sessionId: "S-T1", params: { type: "mousePressed", x: 10, y: 20, button: "left", clickCount: 1 } });
    await t.client.request("browser.key", { projectDir: DIR, key: "a", text: "a" });
    await t.client.request("browser.key", { projectDir: DIR, key: "Enter" });
    await t.client.request("browser.key", { projectDir: DIR, key: "a", text: "a", modifiers: 2 });
    const keys = t.browser.cdp.called("Input.dispatchKeyEvent").map((c) => c.params);
    expect(keys[0]).toMatchObject({ type: "keyDown", key: "a", text: "a", windowsVirtualKeyCode: 65 });
    expect(keys[2]).toMatchObject({ type: "keyDown", key: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
    // Ctrl+A es un atajo: sin texto, para que no escriba una "a".
    expect(keys[4]).toMatchObject({ type: "rawKeyDown", key: "a", modifiers: 2 });
    expect(keys[4]!.text).toBeUndefined();
  });

  test("navegar, historial y la pestaña que abre el agente pasa al frente", async () => {
    const t = await start();
    await t.client.request("browser.open", { projectDir: DIR });
    await t.client.request("browser.navigate", { projectDir: DIR, url: "google.com" });
    await t.client.request("browser.navigate", { projectDir: DIR, url: "localhost:3000/x" });
    expect(t.browser.cdp.called("Page.navigate").map((c) => c.params.url)).toEqual(["https://google.com", "http://localhost:3000/x"]);
    await t.client.request("browser.history", { projectDir: DIR, action: "back" });
    expect(t.browser.cdp.called("Page.navigateToHistoryEntry")[0]!.params).toEqual({ entryId: 10 });
    const changed = t.client.waitFor("browser.changed", (p) => p.activeTargetId === "T2");
    t.browser.cdp.emit("Target.targetCreated", { targetInfo: { targetId: "T2", type: "page", url: "https://example.com/", title: "Example" } });
    expect((await changed).tabs.map((x) => x.targetId)).toEqual(["T1", "T2"]);
    await t.client.request("browser.selectTab", { projectDir: DIR, targetId: "T1" });
    expect(t.browser.cdp.called("Target.activateTarget")[0]!.params).toEqual({ targetId: "T1" });
  });

  test("si Chromium se cae, el estado lo dice y se puede volver a abrir", async () => {
    const t = await start();
    await t.client.request("browser.open", { projectDir: DIR });
    const down = t.client.waitFor("browser.changed", (p) => !p.running);
    t.browser.crash();
    expect(await down).toMatchObject({ running: false, error: "Chromium exited." });
    expect(await rejectionOf(t.client.request("browser.mouse", { projectDir: DIR, type: "mouseMoved", x: 1, y: 1 }))).toMatchObject({ code: "not_found" });
    expect(await t.client.request("browser.open", { projectDir: DIR })).toMatchObject({ running: true, error: null });
  });

  test("sin hello no hay navegador", async () => {
    const t = await start({ authenticate: false });
    expect(await rejectionOf(t.client.request("browser.open", { projectDir: DIR }))).toMatchObject({ code: "unauthorized" });
  });
});
