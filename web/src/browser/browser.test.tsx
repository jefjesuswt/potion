// Navegador compartido en la web (browser.md, estados W1-W9).
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { browserSession } from "../artifacts/ArtifactViewer.tsx";
import type { HubRequest } from "../client/hub-request.ts";
import type { SessionSummary } from "../sessions/types.ts";
import { BrowserOff, isAddress, PageTabs } from "./BrowserView.tsx";
import { latestOnly } from "./latestOnly.ts";
import { cdpModifiers, keyInput, PageInput, pagePoint, type MouseInput } from "./pageInput.ts";
import { createWatch, viewSize } from "./screenWatch.ts";

type Call = { type: string; payload: Record<string, unknown>; done: () => void };
/** Un hub que contesta cuando el test quiere. */
function slowHub(): { calls: Call[]; request: HubRequest } {
  const calls: Call[] = [];
  const request = ((type: string, payload: Record<string, unknown>) => new Promise((ok) => calls.push({ type, payload, done: () => ok(null as never) }))) as HubRequest;
  return { calls, request };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const keyEvent = (key: string, mods: Partial<Record<"altKey" | "ctrlKey" | "metaKey" | "shiftKey", boolean>> = {}, altGr = false) => ({
  key, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...mods, getModifierState: (k: string) => altGr && k === "AltGraph",
});

describe("frames", () => {
  test("only the newest waiting frame is decoded", async () => {
    const seen: number[] = [];
    const ends: Array<() => void> = [];
    const show = latestOnly((n: number) => (seen.push(n), new Promise<void>((ok) => ends.push(ok))));
    [1, 2, 3, 4].forEach(show);
    expect(seen).toEqual([1]);
    ends[0]!();
    await tick();
    expect(seen).toEqual([1, 4]);
  });

  test("a frame that fails to decode does not stop the next one", async () => {
    const seen: number[] = [];
    const show = latestOnly((n: number) => (seen.push(n), Promise.reject(new Error("bad"))));
    show(1);
    await tick();
    show(2);
    expect(seen).toEqual([1, 2]);
  });

  test("closing while a watch is in flight still ends in unwatch", async () => {
    const { calls, request } = slowHub();
    const watch = createWatch("/p", request);
    watch({ size: { width: 400, height: 300 }, restart: false });
    watch({ size: { width: 410, height: 300 }, restart: false });
    watch(null);
    expect(calls.map((c) => c.type)).toEqual(["browser.watch"]);
    calls[0]!.done();
    await tick();
    expect(calls.map((c) => c.type)).toEqual(["browser.watch", "browser.unwatch"]);
  });

  test("reopening at the same size restarts the stream, so a still page is sent again", async () => {
    const { calls, request } = slowHub();
    const watch = createWatch("/p", request);
    const size = { width: 400, height: 300 };
    watch({ size, restart: false });
    watch(null);
    watch({ size, restart: true });
    watch({ size, restart: false });
    for (let i = 0; i < 3; i++) {
      calls[i]!.done();
      await tick();
    }
    expect(calls.map((c) => c.type)).toEqual(["browser.watch", "browser.unwatch", "browser.watch"]);
    expect(calls[2]!.payload).toEqual({ projectDir: "/p", ...size });
  });

  test("view size stays within the protocol limits", () => {
    expect(viewSize(379.6, 90)).toEqual({ width: 379, height: 150 });
    expect(viewSize(9000, 500.2)).toEqual({ width: 4096, height: 500 });
  });
});

describe("input", () => {
  test("points map to page pixels, also when the frame is smaller than the view", () => {
    expect(pagePoint(50, 20, { width: 400, height: 300 }, { width: 800, height: 600 })).toEqual({ x: 100, y: 40 });
    expect(pagePoint(200, 100, { width: 800, height: 300 }, { width: 400, height: 300 })).toEqual({ x: 200, y: 100 });
    expect(pagePoint(-5, 999, { width: 400, height: 300 }, { width: 400, height: 300 })).toEqual({ x: 0, y: 300 });
  });

  test("keys: text, named keys, editing shortcuts and what stays in your browser", () => {
    expect(keyInput(keyEvent("ç"))).toEqual({ key: "ç", text: "ç", modifiers: 0 });
    expect(keyInput(keyEvent("Enter"))).toEqual({ key: "Enter", modifiers: 0 });
    expect(keyInput(keyEvent("a", { metaKey: true }))).toEqual({ key: "a", modifiers: 2 });
    expect(keyInput(keyEvent("@", { ctrlKey: true, altKey: true }, true))).toEqual({ key: "@", text: "@", modifiers: 0 });
    for (const e of [keyEvent("r", { ctrlKey: true }), keyEvent("v", { ctrlKey: true }), keyEvent("Tab", { shiftKey: true }), keyEvent("F5"), keyEvent("Shift", { shiftKey: true }), keyEvent("Dead")]) {
      expect(keyInput(e)).toBeNull();
    }
    expect(cdpModifiers(keyEvent("", { altKey: true, shiftKey: true }))).toBe(9);
  });

  test("wheel adds up while one is in flight, and a click never overtakes it", async () => {
    const { calls, request } = slowHub();
    const input = new PageInput("/p", request);
    const wheel = (deltaY: number): MouseInput => ({ type: "mouseWheel", x: 1, y: 1, deltaY });
    [10, 20, 30].forEach((d) => input.mouse(wheel(d)));
    expect(calls.map((c) => c.payload.deltaY)).toEqual([10]);
    input.click({ x: 5, y: 6 });
    expect(calls.map((c) => [c.payload.type, c.payload.deltaY])).toEqual([["mouseWheel", 10], ["mouseWheel", 50], ["mousePressed", undefined], ["mouseReleased", undefined]]);
    calls[0]!.done();
    await tick();
    expect(calls).toHaveLength(4);
  });

  test("typing sends one key per character, line breaks as Enter", () => {
    const { calls, request } = slowHub();
    void new PageInput("/p", request).type("a😀\r\n", true);
    expect(calls.map((c) => c.payload.key)).toEqual(["a", "😀", "Enter", "Enter"]);
    expect(calls[1]!.payload.text).toBe("😀");
  });
});

describe("states", () => {
  const off = (props: Partial<Parameters<typeof BrowserOff>[0]["browser"]>) => renderToStaticMarkup(<BrowserOff browser={{ state: null, error: null, starting: false, start: () => {}, ...props }} />);
  const state = { projectDir: "/p", running: false, tabs: [], activeTargetId: null, error: null };
  test("loading, no browser, opening and the reason it closed", () => {
    expect(off({})).toContain("Loading…");
    expect(off({})).not.toContain("browser_start");
    expect(off({ state })).toContain("No browser open for this project.");
    expect(off({ state, starting: true })).toContain("Opening…");
    expect(off({ state: { ...state, error: "Chromium exited." } })).toContain("Chromium exited.");
    expect(off({ state: { ...state, error: "Chromium exited." }, error: "CDP connection closed" })).toContain("Chromium exited.");
    expect(off({ error: "Chromium is not installed" })).toContain("Open browser");
  });

  test("addresses: with or without scheme, but not a sentence", () => {
    for (const ok of ["potion.dev", "localhost:3000/a b", "http://127.0.0.1:80/", "about:blank"]) expect(isAddress(ok)).toBe(true);
    for (const no of ["half typed", "https://half typed"]) expect(isAddress(no)).toBe(false);
  });

  test("tabs: title or address, the active one selected", () => {
    const tabs = [{ targetId: "a", url: "http://x/", title: "Home" }, { targetId: "b", url: "http://y/", title: " " }];
    const html = renderToStaticMarkup(<PageTabs state={{ ...state, running: true, tabs, activeTargetId: "b" }} onSelect={() => {}} />);
    expect(html).toContain("Home");
    expect(html).toContain("http://y/");
    expect(html).toMatch(/aria-selected="true"[^>]*browser_tab:b/);
  });

  test("open in browser goes to your latest chat of the project, never an agent task", () => {
    const s = (id: string, projectDir: string, updatedAt: number, startedBy: string) => ({ id, projectDir, updatedAt, startedBy }) as SessionSummary;
    const all = [s("old", "/p", 1, "you"), s("new", "/p", 2, "you"), s("task", "/p", 9, "agent"), s("other", "/q", 8, "you")];
    expect(browserSession(all, "/p")?.id).toBe("new");
    expect(browserSession(all.slice(2, 3), "/p")).toBeNull();
  });
});
