import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHubBus } from "../src/hub-events.ts";
import { BUILD, isCompiledBinary } from "../src/deploy/build-info.ts";
import { hubBinaryRoute, hubBinaryUrl, installFromMain, sha256File } from "../src/deploy/hub-binary.ts";
import { RestartCoordinator } from "../src/deploy/restart-coordinator.ts";
import type { SessionState } from "../src/protocol/index.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

describe("RestartCoordinator (hub.restart)", () => {
  test("sin turnos en marcha reinicia ya; con turnos, espera a que acaben y no programa dos", async () => {
    const bus = createHubBus();
    const notices: string[] = [];
    bus.on("notice", (n) => void notices.push(n.message));
    let states: SessionState[] = ["idle", "running", "waiting_permission"];
    let restarts = 0;
    const rc = new RestartCoordinator({ bus, states: () => states, restart: () => void restarts++, pollMs: 10 });
    expect(rc.request(true)).toEqual({ busySessions: 1 });
    expect(rc.request(true)).toEqual({ busySessions: 1 });
    await Bun.sleep(40);
    expect(restarts).toBe(0);
    states = ["idle", "waiting_permission"]; // esperar tu permiso no es generar
    await Bun.sleep(400);
    expect(restarts).toBe(1);
    expect(notices[0]).toContain("1 running session");
    expect(notices.at(-1)).toBe("Restarting the hub to update…");
  });

  test("whenIdle: false no espera; pasado el plazo máximo, reinicia igual", async () => {
    let restarts = 0;
    new RestartCoordinator({ bus: createHubBus(), states: () => ["running"], restart: () => void restarts++ }).request(false);
    new RestartCoordinator({ bus: createHubBus(), states: () => ["running"], restart: () => void restarts++, pollMs: 10, maxWaitMs: 30 }).request(true);
    await Bun.sleep(450);
    expect(restarts).toBe(2);
  });
});

describe("binario del hub para los nodos", () => {
  test("se sirve solo a un nodo emparejado, y solo si el hub es un binario compilado", async () => {
    const route = hubBinaryRoute((t) => (t === "good" ? { id: "n1" } : null));
    expect((await route.handle(new Request("http://h/node/hub-binary"))).status).toBe(401);
    expect((await route.handle(new Request("http://h/node/hub-binary", { headers: { authorization: "Bearer bad" } }))).status).toBe(401);
    // Los tests corren con `bun`, no con el binario: no hay nada que servir.
    expect(isCompiledBinary()).toBe(false);
    expect((await route.handle(new Request("http://h/node/hub-binary", { headers: { authorization: "Bearer good" } }))).status).toBe(404);
    expect(hubBinaryUrl("ws://192.168.0.182:7317/ws")).toBe("http://192.168.0.182:7317/node/hub-binary");
    expect(isCompiledBinary("/home/u/.local/bin/potion-hub")).toBe(true);
  });

  test("el nodo comprueba el sha256, instala y deja el anterior en .prev; si no cuadra, no toca nada", async () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-selfupdate-"));
    const target = join(dir, "potion-hub");
    writeFileSync(target, "old");
    const src = join(dir, "served");
    writeFileSync(src, "new binary");
    const sha = await sha256File(src);
    let auth = "";
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      auth = new Headers(init?.headers).get("authorization") ?? "";
      return new Response(readFileSync(src));
    }) as unknown as typeof fetch;

    await expect(installFromMain({ url: "http://m/node/hub-binary", token: "tok", sha256: "0".repeat(64), execPath: target, fetchImpl })).rejects.toThrow("Checksum mismatch");
    expect(readFileSync(target, "utf8")).toBe("old");

    await installFromMain({ url: "http://m/node/hub-binary", token: "tok", sha256: sha, execPath: target, fetchImpl });
    expect(auth).toBe("Bearer tok");
    expect(readFileSync(target, "utf8")).toBe("new binary");
    expect(readFileSync(`${target}.prev`, "utf8")).toBe("old");
    expect(existsSync(`${target}.new`)).toBe(false);
  });
});

describe("por el protocolo", () => {
  test("hub.restart llama a onRestart; welcome dice el commit; nodes.update y hub.selfUpdate se niegan donde no tocan", async () => {
    let restarts = 0;
    current = await startTestHub({ onRestart: () => void restarts++ });
    expect(await current.client.request("hub.restart", {})).toEqual({ busySessions: 0 });
    await Bun.sleep(400);
    expect(restarts).toBe(1);
    expect(BUILD.commit).toBe("dev");
    // Desde el código no hay binario para los nodos.
    expect(await rejectionOf(current.client.request("nodes.update", {}))).toMatchObject({ code: "invalid" });
    // Un hub principal no se actualiza solo: lo hace un nodo, cuando se lo pide el principal.
    expect(await rejectionOf(current.client.request("hub.selfUpdate", { sha256: "a".repeat(64), commit: "x" }))).toMatchObject({ code: "forbidden" });
  });
});
