import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { FolderBrowser } from "../src/workspace/folder-browser.ts";
import { GithubRepos } from "../src/workspace/github-repos.ts";
import type { CommandResult } from "../src/shared/run-command.ts";
import { titleFrom } from "../src/sessions/session-service.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

describe("sesiones sin entorno", () => {
  test("sin projectDir, la sesión vive en <home>/chats (que se crea) y se titula con el primer mensaje", async () => {
    current = await startTestHub();
    const { client, runtime } = current;
    const s = (await client.request("session.start", { personaId: "kai", text: "¿Qué opinas de los monorepos?\nDetalles…" })) as { projectDir: string; title: string };
    expect(basename(s.projectDir)).toBe("chats");
    expect(existsSync(s.projectDir)).toBe(true);
    expect(runtime.last.spec.projectDir).toBe(s.projectDir);
    expect(s.title).toBe("Kai · ¿Qué opinas de los monorepos?");
  });

  test("el título se recorta a 48 caracteres; sin texto ni título usa la carpeta", () => {
    expect(titleFrom("a".repeat(60))).toBe("a".repeat(47) + "…");
    expect(titleFrom("   ")).toBeUndefined();
  });
});

describe("explorador de carpetas", () => {
  const root = () => {
    const d = mkdtempSync(join(tmpdir(), "potion-fs-"));
    mkdirSync(join(d, "Zeta"));
    mkdirSync(join(d, "alfa", ".git"), { recursive: true });
    mkdirSync(join(d, ".oculta"));
    writeFileSync(join(d, "nota.txt"), "x");
    return d;
  };

  test("lista solo carpetas visibles, en orden, marcando los repos git; sin ruta empieza en el home", () => {
    const d = root();
    const fb = new FolderBrowser(d);
    const l = fb.list();
    expect(l.path).toBe(d);
    expect(l.entries.map((e) => [e.name, e.isGit])).toEqual([["alfa", true], ["Zeta", false]]);
    expect(fb.list(d, true).entries.map((e) => e.name)).toContain(".oculta");
    expect(fb.list(join(d, "alfa")).parent).toBe(d);
  });

  test("por el protocolo; una ruta que no es carpeta da invalid_path", async () => {
    const d = root();
    current = await startTestHub({ folders: new FolderBrowser(d) });
    const l = (await current.client.request("fs.list", {})) as { home: string; entries: unknown[] };
    expect(l.home).toBe(d);
    expect(l.entries).toHaveLength(2);
    expect(await rejectionOf(current.client.request("fs.list", { path: join(d, "nota.txt") }))).toMatchObject({ code: "invalid_path" });
  });
});

describe("repos de GitHub", () => {
  const fakeGh = (results: Record<string, CommandResult>) => {
    const calls: string[][] = [];
    const run = (cmd: string[]) => {
      calls.push(cmd);
      return results[cmd[2]!] ?? { ok: false, out: "", err: "no esperado" };
    };
    return { calls, gh: new GithubRepos(run) };
  };

  test("lista los repos, los más recientes primero", () => {
    const out = JSON.stringify([
      { nameWithOwner: "yo/viejo", description: null, isPrivate: false, updatedAt: "2026-01-01T00:00:00Z" },
      { nameWithOwner: "yo/potion", description: "agentes", isPrivate: true, updatedAt: "2026-11-01T00:00:00Z" },
    ]);
    const { gh } = fakeGh({ list: { ok: true, out, err: "" } });
    expect(gh.list().map((r) => r.nameWithOwner)).toEqual(["yo/potion", "yo/viejo"]);
    expect(gh.list()[1]!.description).toBe("");
  });

  test("clona en <carpeta>/<nombre>; si ya está clonado lo reutiliza sin llamar a gh", () => {
    const parent = mkdtempSync(join(tmpdir(), "potion-clone-"));
    const { gh, calls } = fakeGh({ clone: { ok: true, out: "", err: "" } });
    expect(gh.clone("yo/potion", parent)).toEqual({ path: join(parent, "potion") });
    expect(calls.at(-1)).toEqual(["gh", "repo", "clone", "yo/potion", join(parent, "potion")]);

    mkdirSync(join(parent, "kitto", ".git"), { recursive: true });
    const before = calls.length;
    expect(gh.clone("yo/kitto", parent).path).toBe(join(parent, "kitto"));
    expect(calls.length).toBe(before);
  });

  test("un repo mal escrito o sin gh da errores claros", async () => {
    const { gh } = fakeGh({ list: { ok: false, out: "", err: "gh: not logged in\nmás" } });
    expect(() => gh.clone("../../etc", tmpdir())).toThrow(/Invalid repo/);
    current = await startTestHub({ github: gh });
    expect(await rejectionOf(current.client.request("github.repos", {}))).toMatchObject({ code: "unavailable", message: expect.stringContaining("not logged in") });
  });
});
