import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseMemoryIndex } from "../src/personas/persona-memory.ts";
import { GitChanges, parseNumstat, parseStatus } from "../src/workspace/git-changes.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

const git = (cwd: string, ...args: string[]) => Bun.spawnSync(["git", "-C", cwd, ...args], { stdout: "pipe", stderr: "pipe" });

/** Repo con un commit (a.txt de 3 líneas) y, encima, cambios sin commitear. */
function repo(): string {
  const d = mkdtempSync(join(tmpdir(), "potion-git-"));
  git(d, "init", "-q", "-b", "main");
  git(d, "config", "user.email", "t@t");
  git(d, "config", "user.name", "t");
  writeFileSync(join(d, "a.txt"), "uno\ndos\ntres\n");
  git(d, "add", ".");
  git(d, "commit", "-q", "-m", "inicio");
  writeFileSync(join(d, "a.txt"), "uno\nDOS\ntres\ncuatro\n");
  mkdirSync(join(d, "src"));
  writeFileSync(join(d, "src", "nuevo archivo.kt"), "fun main() {}\n");
  return d;
}

describe("cambios de la sesión (git)", () => {
  test("rama, archivos cambiados (también los nuevos, con espacios) y sus +/−", () => {
    const d = repo();
    const c = new GitChanges().changes(d);
    expect(c).toMatchObject({ isGit: true, branch: "main" });
    expect(c.files.sort((a, b) => a.path.localeCompare(b.path))).toEqual([
      { path: "a.txt", status: "M", added: 2, removed: 1 },
      { path: "src/nuevo archivo.kt", status: "??", added: 1, removed: 0 },
    ]);
  });

  test("diff de un archivo seguido y de uno nuevo; una ruta fuera del proyecto se rechaza", () => {
    const d = repo();
    const g = new GitChanges();
    const tracked = g.diff(d, "a.txt");
    expect(tracked).toContain("-dos");
    expect(tracked).toContain("+DOS");
    expect(g.diff(d, "src/nuevo archivo.kt")).toContain("+fun main() {}");
    expect(() => g.diff(d, "../../etc/passwd")).toThrow(/Outside the project/);
  });

  test("distingue un worktree de git del repo principal", () => {
    const d = repo();
    const g = new GitChanges();
    expect(g.changes(d).worktree).toBe(false);
    const wt = join(mkdtempSync(join(tmpdir(), "wt-")), "rama");
    Bun.spawnSync(["git", "-C", d, "worktree", "add", "-q", "-b", "potion/x", wt]);
    expect(g.changes(wt)).toMatchObject({ isGit: true, branch: "potion/x", worktree: true });
  });

  test("una carpeta sin git no es un error: no hay rama ni archivos", () => {
    expect(new GitChanges().changes(mkdtempSync(join(tmpdir(), "nogit-")))).toMatchObject({ isGit: false, branch: null, worktree: false, files: [] });
  });

  test("parseo de porcelain y numstat con renombres", () => {
    expect(parseStatus("R  nuevo.kt\0viejo.kt\0 M a.txt\0")).toEqual([{ path: "nuevo.kt", status: "R" }, { path: "a.txt", status: "M" }]);
    expect([...parseNumstat("3\t1\ta.txt\0" + "0\t0\t\0viejo.kt\0nuevo.kt\0" + "-\t-\timg.png\0")]).toEqual([
      ["a.txt", { added: 3, removed: 1 }],
      ["nuevo.kt", { added: 0, removed: 0 }],
      ["img.png", { added: 0, removed: 0 }],
    ]);
  });

  test("por el protocolo, sobre la carpeta de la sesión", async () => {
    current = await startTestHub();
    const d = repo();
    const s = (await current.client.request("session.start", { personaId: "kai", projectDir: d })) as { id: string };
    const c = (await current.client.request("session.changes", { sessionId: s.id })) as { files: unknown[]; branch: string };
    expect(c.branch).toBe("main");
    expect(c.files).toHaveLength(2);
    const r = (await current.client.request("session.diff", { sessionId: s.id, path: "a.txt" })) as { diff: string };
    expect(r.diff).toContain("+cuatro");
    expect(c).toMatchObject({ chat: false });
    expect(await rejectionOf(current.client.request("session.changes", { sessionId: "nada" }))).toMatchObject({ code: "not_found" });
  });

  test("una sesión sin carpeta (solo chat) lo dice, aunque POTION_HOME no sea ~/.potion", async () => {
    current = await startTestHub();
    const s = (await current.client.request("session.start", { personaId: "kai" })) as { id: string };
    expect(await current.client.request("session.changes", { sessionId: s.id })).toMatchObject({ chat: true });
  });
});

describe("memoria de la persona", () => {
  test("lee las líneas `- [Título](archivo) — gancho` e ignora lo demás", () => {
    expect(parseMemoryIndex("# Memoria de Kai\n\n- [TextField compartido](textfield.md) — usa el de shared\n* [Emulador](emu.md)\ntexto suelto\n")).toEqual([
      { title: "TextField compartido", file: "textfield.md", hook: "usa el de shared" },
      { title: "Emulador", file: "emu.md", hook: "" },
    ]);
  });

  test("por el protocolo; una persona desconocida da not_found", async () => {
    current = await startTestHub();
    expect(await current.client.request("persona.memory", { personaId: "kai" })).toEqual([]);
    expect(await rejectionOf(current.client.request("persona.memory", { personaId: "nadie" }))).toMatchObject({ code: "not_found" });
  });
});

describe("crear y editar personas", () => {
  test("persona.save crea, persona.get la devuelve y una segunda creación con el mismo id falla", async () => {
    current = await startTestHub();
    const profile = {
      id: "lia", name: "Lía", role: "worker", runtime: "claude", model: "haiku", permissionMode: "default",
      tools: { allow: ["Read"], deny: [] }, maxTurns: 30, color: "ember", shape: "cloud",
      soul: "Eres Lía, curiosa.", memory: "- [Nota](nota.md) — algo",
    };
    expect(await current.client.request("persona.save", { profile, create: true })).toMatchObject({ id: "lia", shape: "cloud", color: "ember", memoryChars: profile.memory.length });
    const listed = (await current.client.request("personas.list")) as { id: string; memoryChars?: number }[];
    const kaiProfile = (await current.client.request("persona.get", { personaId: "kai" })) as { memory: string };
    expect(listed.find((p) => p.id === "lia")?.memoryChars).toBe(profile.memory.length);
    expect(listed.find((p) => p.id === "kai")?.memoryChars).toBe(kaiProfile.memory.length);
    expect(await current.client.request("persona.get", { personaId: "lia" })).toMatchObject({ name: "Lía", soul: "Eres Lía, curiosa.", tools: { allow: ["Read"] } });
    expect(await current.client.request("persona.memory", { personaId: "lia" })).toEqual([{ title: "Nota", file: "nota.md", hook: "algo" }]);
    expect(await rejectionOf(current.client.request("persona.save", { profile, create: true }))).toMatchObject({ code: "invalid_persona" });
    expect(await rejectionOf(current.client.request("persona.save", { profile: { ...profile, memory: "x".repeat(2201) }, create: false }))).toMatchObject({ code: "memory_full" });
    await current.client.request("persona.save", { profile: { ...profile, name: "Lia", soul: "Otra." } });
    expect(await current.client.request("persona.get", { personaId: "lia" })).toMatchObject({ name: "Lia", soul: "Otra." });
    expect(await rejectionOf(current.client.request("persona.get", { personaId: "nadie" }))).toMatchObject({ code: "not_found" });
  });
});
