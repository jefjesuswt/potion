import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blastRadius, destructiveParts } from "../src/permissions/blast-radius.ts";
import { buildClaudeOptions } from "../src/runtime/claude/claude-runtime.ts";
import { buildLoosePersona } from "../src/personas/loose-personas.ts";
import { startTestHub } from "./fakes/fixtures.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

const git = (cwd: string, ...args: string[]) => Bun.spawnSync(["git", "-C", cwd, ...args], { stdout: "ignore", stderr: "ignore" });

/** Repo con un commit, un archivo cambiado, uno sin seguimiento y una carpeta build/ de 2 archivos. */
function repo(): string {
  const d = mkdtempSync(join(tmpdir(), "potion-blast-"));
  git(d, "init", "-q", "-b", "main");
  git(d, "config", "user.email", "t@t");
  git(d, "config", "user.name", "t");
  writeFileSync(join(d, "a.ts"), "1\n");
  git(d, "add", ".");
  git(d, "commit", "-q", "-m", "inicio");
  writeFileSync(join(d, "a.ts"), "2\n");
  writeFileSync(join(d, "nuevo.ts"), "x\n");
  mkdirSync(join(d, "build"));
  writeFileSync(join(d, "build", "x.js"), "x");
  writeFileSync(join(d, "build", "y.js"), "y");
  return d;
}

describe("blast radius: qué comandos son destructivos", () => {
  test("rm -r/-f, reset --hard, checkout ., restore, clean -f y push --force; siguiendo cd y git -C", () => {
    const kinds = (cmd: string) => destructiveParts(cmd, "/p").map((d) => d.kind);
    expect(kinds("rm -rf build")).toEqual(["rm"]);
    expect(destructiveParts("cd web && rm -r 'dist dir'", "/p")).toEqual([{ kind: "rm", dir: "/p/web", paths: ["/p/web/dist dir"] }]);
    expect(kinds("rm a.txt")).toEqual([]); // sin -r ni -f: lo de siempre
    expect(kinds("git reset --hard HEAD~1")).toEqual(["discard"]);
    expect(kinds("git -C sub checkout -- a.ts")).toEqual(["discard"]);
    expect(destructiveParts("git -C sub checkout -- a.ts", "/p")[0]).toMatchObject({ dir: "/p/sub", paths: ["a.ts"] });
    expect(kinds("git restore --staged a.ts")).toEqual([]);
    expect(kinds("git clean -fd")).toEqual(["clean"]);
    expect(kinds("git clean -n")).toEqual([]);
    expect(kinds("git push --force-with-lease origin main")).toEqual(["force-push"]);
    expect(kinds("git push origin +main")).toEqual(["force-push"]);
    expect(kinds("git status && ls -la; bun test")).toEqual([]);
  });

  test("mide lo que se perdería en un repo de verdad", () => {
    const d = repo();
    expect(blastRadius("rm -rf build", d)).toMatch(/^rm deletes 2 files \(\d+ KB\): build$/);
    expect(blastRadius("git reset --hard", d)).toBe("Uncommitted changes in 1 file are lost: a.ts");
    expect(blastRadius("git clean -fd", d)).toBe("git clean deletes 2 untracked paths: build/, nuevo.ts");
    expect(blastRadius("rm -rf no-existe", d)).toBeUndefined();
    expect(blastRadius("ls", d)).toBeUndefined();
  });
});

describe("blast radius en la sesión", () => {
  test("el hook PreToolUse obliga a preguntar por un Bash destructivo y deja pasar el resto", async () => {
    const options = buildClaudeOptions(
      { persona: buildLoosePersona("claude"), projectDir: "/tmp/repo", settings: { model: "default", effort: null, permissionMode: "default" }, systemPromptAppend: "" },
      { executable: "claude", settingSources: [] },
      async () => ({ behavior: "deny", message: "no" }),
    );
    const hook = options.hooks!.PreToolUse![0].hooks[0];
    const signal = new AbortController().signal;
    const ask = await hook({ cwd: "/tmp/repo", tool_input: { command: "rm -rf dist" } } as never, "t1", { signal });
    expect(ask).toMatchObject({ hookSpecificOutput: { permissionDecision: "ask" } });
    expect(await hook({ cwd: "/tmp/repo", tool_input: { command: "ls" } } as never, "t2", { signal })).toEqual({ continue: true });
  });

  test("la tarjeta de permiso trae el informe y abre en «Deny»", async () => {
    current = await startTestHub();
    const d = repo();
    const s = (await current.client.request("session.start", { personaId: "kai", projectDir: d })) as { id: string };
    void current.runtime.last.ask("Bash", { command: "rm -rf build" });
    const req = (await current.client.waitFor("permission.requested")) as { impact?: string; defaultToNo?: boolean; sessionId: string };
    expect(req.sessionId).toBe(s.id);
    expect(req.impact).toMatch(/^rm deletes 2 files/);
    expect(req.defaultToNo).toBe(true);
  });
});
