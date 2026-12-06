import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "../src/store/database.ts";
import { SessionRepository, type SessionRecord } from "../src/store/session-repository.ts";
import { environmentOf } from "../src/workspace/environment.ts";
import type { Card, SessionSummary } from "../src/protocol/index.ts";
import { startTestHub } from "./fakes/fixtures.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

const git = (cwd: string, ...args: string[]) => Bun.spawnSync(["git", "-C", cwd, ...args], { stdout: "ignore", stderr: "ignore" });

/** Un repo con un commit y un worktree enlazado fuera de él (como los de ~/.potion/worktrees). */
function repoWithWorktree(): { repo: string; wt: string } {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "potion-env-")));
  const repo = join(root, "potion");
  Bun.spawnSync(["git", "init", "-q", "-b", "main", repo]);
  git(repo, "config", "user.email", "t@t");
  git(repo, "config", "user.name", "t");
  writeFileSync(join(repo, "a.ts"), "1\n");
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "inicio");
  const wt = join(root, "worktrees", "potion-abcd1234");
  git(repo, "worktree", "add", "-q", "-b", "potion/abcd1234", wt, "HEAD");
  return { repo, wt };
}

describe("environmentOf", () => {
  test("un worktree es su repo principal; una carpeta normal, ella misma; la de los chats, ninguno", () => {
    const { repo, wt } = repoWithWorktree();
    expect(environmentOf(wt)).toBe(repo);
    expect(environmentOf(repo)).toBe(repo);
    const plain = mkdtempSync(join(tmpdir(), "potion-plain-"));
    expect(environmentOf(plain)).toBe(plain);
    expect(environmentOf(plain, plain)).toBeNull();
  });
});

describe("sesiones y tarjetas", () => {
  test("session.start guarda el environment: el repo para un worktree y null para un chat sin carpeta", async () => {
    current = await startTestHub();
    const { repo, wt } = repoWithWorktree();
    const worker = (await current.client.request("session.start", { personaId: "kai", projectDir: wt })) as SessionSummary;
    expect(worker.environment).toBe(repo);
    const chat = (await current.client.request("session.start", { personaId: "kai" })) as SessionSummary;
    expect(chat.environment).toBeNull();
    // Se guarda: la lista lo trae igual.
    const list = (await current.client.request("sessions.list", {})) as SessionSummary[];
    expect(list.find((s) => s.id === worker.id)?.environment).toBe(repo);
    expect(list.find((s) => s.id === chat.id)?.environment).toBeNull();
  });

  test("una tarjeta creada en un worktree lleva el environment de su repo", async () => {
    current = await startTestHub();
    const { repo, wt } = repoWithWorktree();
    const card = (await current.client.request("card.create", { projectDir: wt, title: "Algo", body: "" })) as Card;
    expect(card.environment).toBe(repo);
  });

  test("al arrancar, las sesiones antiguas lo calculan; un worktree que ya no existe hereda el de quien la lanzó", () => {
    const repo = new SessionRepository(openDatabase(":memory:"));
    const base = { personaId: "kai", title: "t", state: "stopped", runtimeSessionId: null, model: "m", effort: null, permissionMode: "default", updatedAt: 1 } as const;
    const rec = (id: string, projectDir: string, parentSessionId: string | null, createdAt: number): SessionRecord => ({ ...base, id, projectDir, parentSessionId, createdAt });
    repo.insert(rec("coord", "/p/potion", null, 1));
    repo.insert(rec("worker", "/home/u/.potion/worktrees/potion-abcd1234", "coord", 2));
    repo.insert(rec("chat", "/home/u/.potion/chats", null, 3));
    const filled = repo.backfillEnvironment(
      (dir) => (dir === "/home/u/.potion/chats" ? null : dir),
      (dir) => dir.startsWith("/home/u/.potion/worktrees/"),
    );
    expect(filled).toBe(3);
    expect(repo.get("worker")?.environment).toBe("/p/potion");
    expect(repo.get("chat")?.environment).toBeNull();
    expect(repo.backfillEnvironment(() => "x", () => false)).toBe(0);
  });
});
