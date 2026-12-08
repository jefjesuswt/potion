import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reviewMaterial } from "../src/board/review-material.ts";
import type { Card, Evidence } from "../src/protocol/index.ts";
import { GitChanges } from "../src/workspace/git-changes.ts";

const git = (cwd: string, ...args: string[]) => {
  const r = Bun.spawnSync(["git", "-C", cwd, ...args], { stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr.toString()}`);
  return r.stdout.toString();
};

/** Repo con main y un worktree `potion/wt` que tiene un commit propio y un cambio sin commit. */
function worktreeWithCommitAndPending(): { repo: string; wt: string } {
  const repo = mkdtempSync(join(tmpdir(), "potion-review-"));
  git(repo, "init", "-q", "-b", "main");
  git(repo, "config", "user.email", "t@t");
  git(repo, "config", "user.name", "t");
  writeFileSync(join(repo, "base.txt"), "base\n");
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "inicio");

  const wt = join(mkdtempSync(join(tmpdir(), "potion-review-wt-")), "wt");
  git(repo, "worktree", "add", "-q", "-b", "potion/wt", wt);
  writeFileSync(join(wt, "commit.txt"), "linea del commit\n");
  git(wt, "add", ".");
  git(wt, "commit", "-q", "-m", "trabajo del worker");
  writeFileSync(join(wt, "pendiente.txt"), "linea sin commit\n");
  writeFileSync(join(wt, "base.txt"), "base\nlinea en seguido\n");
  return { repo, wt };
}

function card(overrides: Partial<Card> = {}): Card {
  return {
    id: "card-1",
    projectDir: "",
    title: "Hub: el material de revisión no ve los cambios con commit",
    body: "",
    status: "review",
    assignees: [],
    evidence: [],
    verdicts: [],
    comments: [],
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

describe("material de revisión", () => {
  test("incluye el commit propio del worktree y lo que aún no tiene commit", () => {
    const { wt } = worktreeWithCommitAndPending();
    const material = reviewMaterial(card({ projectDir: wt }), wt, new GitChanges());

    expect(material).toContain("linea del commit");
    expect(material).toContain("linea sin commit");
  });

  test("un .diff de evidencia se incluye como texto", () => {
    const { wt } = worktreeWithCommitAndPending();
    // Fuera del worktree: así el contenido solo puede llegar por la sección de evidencia.
    const evidencePath = join(mkdtempSync(join(tmpdir(), "potion-evidencia-")), "cambio.diff");
    writeFileSync(evidencePath, "diff --git a/x b/x\n+contenido de la evidencia\n");
    const evidence: Evidence = { id: "e1", path: evidencePath, kind: "other", addedBy: { kind: "human" }, addedAt: 0 };
    const material = reviewMaterial(card({ projectDir: wt, evidence: [evidence] }), wt, new GitChanges());

    expect(material).toContain("### e1 [other]");
    expect(material).toContain("+contenido de la evidencia");
  });

  test("tras rebasar sobre origin/main, el diff no trae lo de otras PRs ya fusionadas", () => {
    const repo = mkdtempSync(join(tmpdir(), "potion-review-rebase-"));
    git(repo, "init", "-q", "-b", "main");
    git(repo, "config", "user.email", "t@t");
    git(repo, "config", "user.name", "t");
    writeFileSync(join(repo, "base.txt"), "base\n");
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "inicio");
    // Otra PR fusionada en el remoto: origin/main avanza, el main local se queda atrás.
    writeFileSync(join(repo, "otro.txt"), "linea de otra PR\n");
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "otra PR");
    const originMain = git(repo, "rev-parse", "HEAD").trim();
    git(repo, "update-ref", "refs/remotes/origin/main", originMain);
    git(repo, "reset", "-q", "--hard", "HEAD~1"); // el main local se queda atrás (base vieja 4bb3bfa)
    // El worker rebasa su rama sobre origin/main y sigue trabajando encima.
    const wt = join(mkdtempSync(join(tmpdir(), "potion-review-wt-")), "wt");
    git(repo, "worktree", "add", "-q", "-b", "potion/wt", wt, originMain);
    writeFileSync(join(wt, "mio.txt"), "linea de mi tarjeta\n");
    git(wt, "add", ".");
    git(wt, "commit", "-q", "-m", "trabajo del worker");

    const material = reviewMaterial(card({ projectDir: wt }), wt, new GitChanges());

    expect(material).toContain("linea de mi tarjeta");
    expect(material).not.toContain("linea de otra PR");
  });

  test("si el diff sigue siendo enorme, lista los archivos y avisa en vez de truncar en silencio", () => {
    const { wt } = worktreeWithCommitAndPending();
    writeFileSync(join(wt, "grande.txt"), `${"x".repeat(40_000)}\n`);
    git(wt, "add", ".");
    git(wt, "commit", "-q", "-m", "cambio enorme");
    const material = reviewMaterial(card({ projectDir: wt }), wt, new GitChanges());

    expect(material).toContain("grande.txt");
    expect(material).toMatch(/demasiado grande|supera el l.mite|aviso/i);
  });
});
