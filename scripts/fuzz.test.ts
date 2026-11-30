import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { FUZZ_RUNS, fuzz, type Rng } from "../hub/test/fakes/fuzz.ts";
import { checkFeatureMap, type Change } from "./invariants.ts";
import { checkVersionSync, setVersion, TARGETS } from "./version.ts";

// Fuzz de 0044: fines de línea mezclados (version.ts) y listas de cambios al azar (checkFeatureMap).

const semver = (r: Rng) => `${r.int(20)}.${r.int(20)}.${r.int(20)}`;

/** Una pieza con la versión v y ruido alrededor, con LF o CRLF. */
function piece(path: string, v: string, r: Rng): string {
  const t = TARGETS.find((x) => x.path === path)!;
  const noise = () => Array.from({ length: r.int(4) }, () => `# ${r.text(12).replace(/[\r\n]/g, "")}`);
  const body = path.endsWith("build.gradle.kts") && path.includes("android")
    ? [`        versionCode = ${TARGETS[4]!.render(v).trim().split(" = ")[1]}`, `        versionName = "${v}"`]
    : t.render(v).split("\n");
  return [...noise(), ...body, ...noise(), ""].join("\n");
}

function repo(v: string, r: Rng, crlf: (path: string) => boolean): string {
  const root = mkdtempSync(join(tmpdir(), "potion-fuzz-version-"));
  for (const path of new Set(TARGETS.map((t) => t.path))) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    const text = piece(path, v, r);
    writeFileSync(join(root, path), crlf(path) ? text.replace(/\n/g, "\r\n") : text);
  }
  writeFileSync(join(root, "VERSION"), `${v}\n`);
  return root;
}

const read = (root: string) => (p: string) => readFileSync(join(root, p), "utf8");

describe("fuzz: version con LF y CRLF", () => {
  test("coincide con cualquier mezcla de fines de línea; set conserva el de cada archivo y vuelve a coincidir", async () => {
    await fuzz(FUZZ_RUNS / 20, (r) => {
      const v = semver(r);
      const eol = new Map<string, boolean>();
      const root = repo(v, r, (p) => {
        const c = r.bool();
        eol.set(p, c);
        return c;
      });
      expect(checkVersionSync(v, read(root))).toEqual([]);
      const other = semver(r);
      if (other !== v) expect(checkVersionSync(other, read(root)).length).toBeGreaterThan(0);
      setVersion(root, other);
      expect(checkVersionSync(other, read(root))).toEqual([]);
      for (const [p, crlf] of eol) {
        const text = read(root)(p);
        expect(text.includes("\r\r")).toBe(false);
        if (crlf) expect(/[^\r]\n/.test(text)).toBe(false);
        else expect(text.includes("\r")).toBe(false);
      }
    });
  });
});

const PATHS = [
  "app/ui/src/commonMain/kotlin/dev/potion/ui/x/Screen.kt",
  "app/ui/src/commonTest/kotlin/X.kt",
  "gpui/src/ui/board/new_view.rs",
  "gpui/src/ui/board/new_view_test.rs",
  "hub/src/board/x.ts",
  "docs/features/login.md",
  "docs/features/gates.md",
  "docs/features/_template.md",
  "docs/features/sub/login.md",
  "README.md",
];

describe("fuzz: checkFeatureMap", () => {
  test("con o sin feature de tarjeta, falla exactamente cuando hay UI nueva sin su feature map", async () => {
    await fuzz(FUZZ_RUNS * 5, (r) => {
      const changes: Change[] = r.subset(PATHS).map((path) => ({ path, status: r.pick(["A", "M", "D", "?"]) }));
      const feature = r.bool() ? r.pick(["login", "gates", "rutinas"]) : undefined;
      const newUi = changes.some((c) => (c.status === "A" || c.status === "?") && /^(app\/ui\/src\/commonMain\/.*\.kt|gpui\/src\/.*(?<!_test)\.rs)$/.test(c.path));
      const live = changes.filter((c) => c.status !== "D").map((c) => c.path);
      const documented = feature ? live.includes(`docs/features/${feature}.md`) : live.some((p) => /^docs\/features\/(?!_template\.md$)[^/]+\.md$/.test(p));
      const problems = checkFeatureMap(changes, feature);
      expect(problems.length).toBe(newUi && !documented ? 1 : 0);
      if (problems.length && feature) expect(problems[0]!.message).toContain(`docs/features/${feature}.md`);
    });
  });
});
