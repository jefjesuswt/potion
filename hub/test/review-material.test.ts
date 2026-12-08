import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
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
    writeFileSync(join(wt, "grande.txt"), `${"x".repeat(120_000)}\n`);
    git(wt, "add", ".");
    git(wt, "commit", "-q", "-m", "cambio enorme");
    const material = reviewMaterial(card({ projectDir: wt }), wt, new GitChanges());

    expect(material).toContain("grande.txt");
    expect(material).toMatch(/demasiado grande|supera el l.mite|aviso/i);
  });
});

describe("material de revisión sin lockfiles ni generados (77bd0681)", () => {
  test("un bun.lock grande y un gen.ts generado salen como una línea y el .ts normal va entero", () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-review-omit-"));
    mkdirSync(join(dir, "web", "src", "protocol"), { recursive: true });
    mkdirSync(join(dir, "src"), { recursive: true });
    // El generado lleva marca en la cabecera.
    writeFileSync(
      join(dir, "web", "src", "protocol", "gen.ts"),
      "// Code generated by gen-protocol.ts. DO NOT EDIT.\nexport const x = 1;\n",
    );
    const lockBody = `${"+BUNLOCK_" + "x".repeat(96)}\n`.repeat(400);
    const lockDiff =
      "diff --git a/web/bun.lock b/web/bun.lock\n--- a/web/bun.lock\n+++ b/web/bun.lock\n" + lockBody;
    const genBody = `${"+GENTS_" + "y".repeat(96)}\n`.repeat(400);
    const genDiff =
      "diff --git a/web/src/protocol/gen.ts b/web/src/protocol/gen.ts\n--- a/web/src/protocol/gen.ts\n+++ b/web/src/protocol/gen.ts\n" +
      genBody;
    // El .ts normal va en medio: hoy el corte se lo come.
    const normalDiff =
      "diff --git a/src/hub.ts b/src/hub.ts\n--- a/src/hub.ts\n+++ b/src/hub.ts\n+ MARCADOR_TS_NORMAL_VISIBLE_77bd0681\n";
    const diffs: Record<string, string> = {
      "web/bun.lock": lockDiff,
      "src/hub.ts": normalDiff,
      "web/src/protocol/gen.ts": genDiff,
    };
    const fake = {
      changes: () => ({
        projectDir: dir,
        isGit: true,
        branch: "potion/wt",
        worktree: true,
        files: Object.keys(diffs).map((path) => ({ path, status: "M" as const, added: 1, removed: 0 })),
      }),
      diff: (_d: string, path: string) => diffs[path] ?? "",
    };
    const material = reviewMaterial(card({ projectDir: dir }), dir, fake);

    expect(material).toContain("MARCADOR_TS_NORMAL_VISIBLE_77bd0681");
    expect(material).toContain("web/bun.lock");
    expect(material).toContain("omitido: lockfile");
    expect(material).toContain("web/src/protocol/gen.ts");
    expect(material).toContain("omitido: generado");
    expect(material).not.toContain("BUNLOCK_");
    expect(material).not.toContain("GENTS_");
  });

  test("un .ts normal de 50k va entero (DIFF_MAX 100_000)", () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-review-limit-"));
    const body = `${"+linea_" + "z".repeat(96)}\n`.repeat(500);
    const marker = "+ MARCADOR_LIMITE_100K_77bd0681\n";
    const half = Math.floor(500 / 2);
    const lines = body.split("\n");
    lines.splice(half, 0, marker.trim());
    const bigDiff =
      "diff --git a/src/grande.ts b/src/grande.ts\n--- a/src/grande.ts\n+++ b/src/grande.ts\n" + lines.join("\n");
    const fake = {
      changes: () => ({
        projectDir: dir,
        isGit: true,
        branch: "potion/wt",
        worktree: true,
        files: [{ path: "src/grande.ts", status: "M" as const, added: 500, removed: 0 }],
      }),
      diff: () => bigDiff,
    };
    const material = reviewMaterial(card({ projectDir: dir }), dir, fake);

    expect(material).toContain("MARCADOR_LIMITE_100K_77bd0681");
    expect(material).not.toMatch(/supera el l.mite|aviso/i);
  });
});

describe("material de revisión por el camino diffFrom (77bd0681)", () => {
  const lockBody = `${"+BUNLOCK_" + "x".repeat(96)}\n`.repeat(400);
  const genBody = `${"+GENTS_" + "y".repeat(96)}\n`.repeat(400);
  const combined = (lock: string, gen: string, normal: string) =>
    "diff --git a/web/bun.lock b/web/bun.lock\n--- a/web/bun.lock\n+++ b/web/bun.lock\n" +
    lock +
    "diff --git a/web/src/protocol/gen.ts b/web/src/protocol/gen.ts\n--- a/web/src/protocol/gen.ts\n+++ b/web/src/protocol/gen.ts\n" +
    gen +
    "diff --git a/src/hub.ts b/src/hub.ts\n--- a/src/hub.ts\n+++ b/src/hub.ts\n" +
    normal;
  const fakeFrom = (dir: string, text: string) => ({
    changes: () => ({
      projectDir: dir,
      isGit: true,
      branch: "potion/wt",
      worktree: true,
      files: [],
    }),
    reviewBase: () => "base123",
    diffFrom: () => text,
    filesFrom: () => ["web/bun.lock", "web/src/protocol/gen.ts", "src/hub.ts"],
    diff: () => "",
  });

  test("cada omitido va en su propia línea y el .ts normal va entero", () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-review-from-"));
    mkdirSync(join(dir, "web", "src", "protocol"), { recursive: true });
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "web", "src", "protocol", "gen.ts"),
      "// Code generated by gen-protocol.ts. DO NOT EDIT.\nexport const x = 1;\n",
    );
    const material = reviewMaterial(
      card({ projectDir: dir }),
      dir,
      fakeFrom(dir, combined(lockBody, genBody, "+ MARCADOR_REAL_DIFFFROM_77bd0681\n")),
    );

    expect(material).toContain("MARCADOR_REAL_DIFFFROM_77bd0681");
    expect(material).toMatch(/omitido: lockfile\)\n/);
    expect(material).toMatch(/omitido: generado\)\n/);
    expect(material).not.toContain(")diff --git");
    expect(material).not.toContain("BUNLOCK_");
    expect(material).not.toContain("GENTS_");
  });

  test("el generador gen-protocol.ts no se oculta aunque su plantilla mencione generated", () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-review-gen-"));
    mkdirSync(join(dir, "web", "scripts"), { recursive: true });
    // Fuente, no generado: el "Code generated ... DO NOT EDIT" vive en un string, no en un comentario.
    writeFileSync(
      join(dir, "web", "scripts", "gen-protocol.ts"),
      '// Genera web/src/protocol/gen.ts a partir del esquema.\nconst header = "// Code generated by gen-protocol.ts. DO NOT EDIT.\\n";\nexport const marker = 1;\n',
    );
    const text =
      "diff --git a/web/scripts/gen-protocol.ts b/web/scripts/gen-protocol.ts\n--- a/web/scripts/gen-protocol.ts\n+++ b/web/scripts/gen-protocol.ts\n+// Genera web/src/protocol/gen.ts a partir del esquema.\n+const header = 1;\n+MARCADOR_GENERADOR_VISIBLE_77bd0681\n";
    const fake = {
      ...fakeFrom(dir, text),
      filesFrom: () => ["web/scripts/gen-protocol.ts"],
    };
    const material = reviewMaterial(card({ projectDir: dir }), dir, fake);

    expect(material).toContain("MARCADOR_GENERADOR_VISIBLE_77bd0681");
    expect(material).toContain("Genera web/src/protocol/gen.ts");
    expect(material).not.toContain("omitido");
  });
});
