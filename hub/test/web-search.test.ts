import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_SEARXNG_URL, loadConfig } from "../src/config/config.ts";
import { SearxngService } from "../src/search/searxng-autostart.ts";
import { SearxngClient, type FetchLike } from "../src/search/searxng-client.ts";
import type { HubTool } from "../src/runtime/agent-runtime.ts";
import { startTestHub } from "./fakes/fixtures.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

function writePersona(personasDir: string, id: string, role: string) {
  mkdirSync(join(personasDir, id), { recursive: true });
  writeFileSync(
    join(personasDir, id, "persona.yaml"),
    `id: ${id}\nname: ${id[0]!.toUpperCase()}${id.slice(1)}\nrole: ${role}\nmodel: haiku\n`,
  );
}

describe("configuración de búsqueda", () => {
  test("usa el valor por defecto, config.yaml o POTION_SEARXNG_URL", () => {
    const home = mkdtempSync(join(tmpdir(), "potion-search-cfg-"));
    expect(loadConfig({ POTION_HOME: home }).search).toEqual({
      searxngUrl: DEFAULT_SEARXNG_URL,
      autostart: true,
    });

    writeFileSync(join(home, "config.yaml"), "search:\n  searxngUrl: http://127.0.0.1:9999\n  autostart: false\n");
    expect(loadConfig({ POTION_HOME: home }).search).toEqual({
      searxngUrl: "http://127.0.0.1:9999",
      autostart: false,
    });

    expect(loadConfig({ POTION_HOME: home, POTION_SEARXNG_URL: "http://10.0.0.5:8888" }).search).toEqual({
      searxngUrl: "http://10.0.0.5:8888",
      autostart: false,
    });
  });
});

describe("SearxngClient", () => {
  test("envía la URL y los parámetros esperados, recorta snippet a 300 y descarta resultados sin url", async () => {
    const seen: string[] = [];
    const fakeFetch: FetchLike = async (input) => {
      seen.push(String(input));
      return new Response(
        JSON.stringify({
          results: [
            { title: "Sin URL", content: "ignorar" },
            { title: "  Resultado 1  ", url: "https://example.com/1", content: "a".repeat(350) },
            { title: "Resultado 2", url: "https://example.com/2", content: "breve" },
            { title: "Resultado 3", url: "https://example.com/3", content: "sobra por limit" },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const client = new SearxngClient({ baseUrl: "http://127.0.0.1:8888/", fetch: fakeFetch });
    const res = await client.search({ query: "potion mcp", language: "es", limit: 2 });

    expect(seen).toEqual(["http://127.0.0.1:8888/search?q=potion+mcp&format=json&language=es&pageno=1"]);
    expect(res).toEqual({
      results: [
        { title: "Resultado 1", url: "https://example.com/1", snippet: "a".repeat(300) },
        { title: "Resultado 2", url: "https://example.com/2", snippet: "breve" },
      ],
    });
  });

  test("usa language=auto y limit=5 por defecto", async () => {
    let url = "";
    const fakeFetch: FetchLike = async (input) => {
      url = String(input);
      return new Response(
        JSON.stringify({
          results: Array.from({ length: 8 }, (_, i) => ({
            title: `T${i}`,
            url: `https://example.com/${i}`,
            content: `C${i}`,
          })),
        }),
        { status: 200 },
      );
    };

    const client = new SearxngClient({ baseUrl: "http://127.0.0.1:8888", fetch: fakeFetch });
    const res = await client.search({ query: "bun test" });
    expect(url).toBe("http://127.0.0.1:8888/search?q=bun+test&format=json&language=auto&pageno=1");
    expect(res.results).toHaveLength(5);
  });

  test("devuelve un error claro si SearXNG no responde", async () => {
    const fakeFetch: FetchLike = async () => {
      throw new Error("ECONNREFUSED");
    };
    const client = new SearxngClient({ baseUrl: "http://127.0.0.1:8888", fetch: fakeFetch });
    await expect(client.search({ query: "hola" })).rejects.toThrow(
      "web_search: SearXNG is not reachable at http://127.0.0.1:8888 (is the container running?)",
    );
  });
});

describe("herramienta MCP web_search y roles", () => {
  test("los cuatro roles reciben web_search y la herramienta funciona con fetch inyectado", async () => {
    const seen: string[] = [];
    const fakeFetch: FetchLike = async (input) => {
      seen.push(String(input));
      return new Response(
        JSON.stringify({
          results: [{ title: "Potion", url: "https://potion.example", content: "x".repeat(400) }],
        }),
        { status: 200 },
      );
    };

    current = await startTestHub({
      maxConcurrentSessions: 4,
      search: { searxngUrl: "http://127.0.0.1:8888", autostart: false, fetch: fakeFetch },
    });
    writePersona(current.personasDir, "ada", "coordinador");
    writePersona(current.personasDir, "rev", "revisor");
    writePersona(current.personasDir, "vera", "verificador");

    for (const personaId of ["ada", "rev", "vera", "kai"]) {
      await current.client.request("session.start", { personaId, projectDir: current.projectDir });
      const tool = current.runtime.last.spec.hubTools?.find((t: HubTool) => t.name === "web_search");
      expect(tool, `${personaId} debe recibir web_search`).toBeDefined();
      expect(tool!.description).toBe(
        "Search the web (local SearXNG). Use it instead of opening google.com in the shared browser. Returns title, url and snippet; open a result with the browser only if you need the full page.",
      );
    }

    const tool = current.runtime.last.spec.hubTools!.find((t: HubTool) => t.name === "web_search")!;
    const out = await tool.run({ query: "searxng" });
    expect(out.isError).toBeUndefined();
    expect(JSON.parse(out.text)).toEqual({
      results: [{ title: "Potion", url: "https://potion.example", snippet: "x".repeat(300) }],
    });
    expect(seen).toEqual(["http://127.0.0.1:8888/search?q=searxng&format=json&language=auto&pageno=1"]);
  });

  test("si SearXNG no responde, web_search devuelve isError con el mensaje claro y el hub sigue vivo", async () => {
    const fakeFetch: FetchLike = async () => {
      throw new Error("connect ECONNREFUSED");
    };
    current = await startTestHub({
      search: { searxngUrl: "http://127.0.0.1:8888", autostart: false, fetch: fakeFetch },
    });
    await current.client.request("session.start", { personaId: "kai", projectDir: current.projectDir });
    const tool = current.runtime.last.spec.hubTools!.find((t: HubTool) => t.name === "web_search")!;

    const out = await tool.run({ query: "test" });
    expect(out.isError).toBe(true);
    expect(out.text).toContain("web_search: SearXNG is not reachable at http://127.0.0.1:8888 (is the container running?)");
    // El hub sigue respondiendo peticiones tras el error.
    expect(await current.client.request("personas.list", {})).toBeArray();
  });
});

describe("arranque automático de SearXNG", () => {
  test("si no responde y el contenedor existe, ejecuta podman start searxng", async () => {
    const calls: string[][] = [];
    const svc = new SearxngService({
      baseUrl: "http://127.0.0.1:8888",
      autostart: true,
      fetch: async () => {
        throw new Error("ECONNREFUSED");
      },
      which: (bin) => (bin === "podman" ? "/usr/bin/podman" : null),
      run: async (cmd) => {
        calls.push(cmd);
        return { ok: true, out: "", err: "" };
      },
    });

    expect(await svc.autostart()).toBe(true);
    expect(calls).toEqual([
      ["podman", "container", "exists", "searxng"],
      ["podman", "start", "searxng"],
    ]);
  });

  test("si ya responde, no llama a podman", async () => {
    const calls: string[][] = [];
    const svc = new SearxngService({
      baseUrl: "http://127.0.0.1:8888",
      autostart: true,
      fetch: async () => new Response("ok", { status: 200 }),
      which: () => "/usr/bin/podman",
      run: async (cmd) => {
        calls.push(cmd);
        return { ok: true, out: "", err: "" };
      },
    });

    expect(await svc.autostart()).toBe(false);
    expect(calls).toEqual([]);
  });

  test("si autostart es false, no llama a podman", async () => {
    const calls: string[][] = [];
    const svc = new SearxngService({
      baseUrl: "http://127.0.0.1:8888",
      autostart: false,
      fetch: async () => {
        throw new Error("ECONNREFUSED");
      },
      which: () => "/usr/bin/podman",
      run: async (cmd) => {
        calls.push(cmd);
        return { ok: true, out: "", err: "" };
      },
    });

    expect(await svc.autostart()).toBe(false);
    expect(calls).toEqual([]);
  });

  test("si podman start falla, registra el aviso y no lanza excepción", async () => {
    const warnings: string[] = [];
    const svc = new SearxngService({
      baseUrl: "http://127.0.0.1:8888",
      autostart: true,
      fetch: async () => {
        throw new Error("ECONNREFUSED");
      },
      which: () => "/usr/bin/podman",
      run: async (cmd) =>
        cmd[1] === "start" ? { ok: false, out: "", err: "permission denied" } : { ok: true, out: "", err: "" },
      warn: (m) => warnings.push(m),
    });

    expect(await svc.autostart()).toBe(false);
    expect(warnings).toEqual(["SearXNG not started: permission denied"]);
  });
});

describe("protocolo de servicios locales (search.status, search.control, hub.shutdown)", () => {
  test("search.status informa not_installed si podman container exists falla", async () => {
    current = await startTestHub({
      search: {
        searxngUrl: "http://127.0.0.1:8888",
        autostart: false,
        fetch: async () => {
          throw new Error("ECONNREFUSED");
        },
        which: () => "/usr/bin/podman",
        run: async () => ({ ok: false, out: "", err: "no such container" }),
      },
    });

    expect(await current.client.request("search.status", {})).toEqual({
      url: "http://127.0.0.1:8888",
      state: "not_installed",
      autostart: false,
    });
  });

  test("search.control llama a podman con la acción y devuelve el nuevo search.status", async () => {
    const calls: string[][] = [];
    let reachable = false;
    current = await startTestHub({
      search: {
        searxngUrl: "http://127.0.0.1:8888",
        autostart: true,
        fetch: async () => {
          if (reachable) return new Response("ok", { status: 200 });
          throw new Error("ECONNREFUSED");
        },
        which: () => "/usr/bin/podman",
        run: async (cmd) => {
          calls.push(cmd);
          if (cmd[1] === "start" || cmd[1] === "restart") reachable = true;
          if (cmd[1] === "stop") reachable = false;
          return { ok: true, out: "", err: "" };
        },
      },
    });
    // Espera un tick por si el autostart en segundo plano corrió al arrancar.
    await Bun.sleep(10);
    calls.length = 0;

    expect(await current.client.request("search.control", { action: "stop" })).toEqual({
      url: "http://127.0.0.1:8888",
      state: "stopped",
      autostart: true,
    });
    expect(await current.client.request("search.control", { action: "restart" })).toEqual({
      url: "http://127.0.0.1:8888",
      state: "running",
      autostart: true,
    });
    expect(calls).toEqual([
      ["podman", "stop", "searxng"],
      ["podman", "container", "exists", "searxng"],
      ["podman", "restart", "searxng"],
    ]);
  });

  test("hub.shutdown responde {} y llama al cierre inyectado", async () => {
    let shutdownCalls = 0;
    current = await startTestHub({
      onShutdown: () => {
        shutdownCalls++;
      },
    });

    expect(await current.client.request("hub.shutdown", {})).toEqual({});
    await Bun.sleep(50);
    expect(shutdownCalls).toBe(1);
  });
});
