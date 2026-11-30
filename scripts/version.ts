// Versión única de Potion (semver). `VERSION` en la raíz es la fuente de verdad; este script la copia a cada
// pieza y `invariants` comprueba que coinciden. El protocolo tiene su propia versión (hub/src/protocol).
//   bun scripts/version.ts            → muestra la versión y si todo coincide
//   bun scripts/version.ts set 0.2.0  → la cambia en VERSION y en todas las piezas
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Problem } from "./invariants.ts";

export const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

/** Dónde vive la versión en cada pieza: cómo leerla y cómo reescribirla. */
type Target = { path: string; pattern: RegExp; render: (v: string) => string };

export const TARGETS: Target[] = [
  { path: "hub/package.json", pattern: /^  "version": "([^"]+)",$/m, render: (v) => `  "version": "${v}",` },
  { path: "gpui/Cargo.toml", pattern: /^version = "([^"]+)"$/m, render: (v) => `version = "${v}"` },
  {
    path: "gpui/Cargo.lock",
    pattern: /^name = "potion-gpui"\nversion = "([^"]+)"$/m,
    render: (v) => `name = "potion-gpui"\nversion = "${v}"`,
  },
  { path: "app/androidApp/build.gradle.kts", pattern: /^        versionName = "([^"]+)"$/m, render: (v) => `        versionName = "${v}"` },
  {
    path: "app/androidApp/build.gradle.kts",
    pattern: /^        versionCode = (\d+)$/m,
    render: (v) => `        versionCode = ${versionCode(v)}`,
  },
  { path: "app/desktopApp/build.gradle.kts", pattern: /^            packageVersion = "([^"]+)"$/m, render: (v) => `            packageVersion = "${v}"` },
];

/** Android exige un entero creciente: 0.1.0 → 100, 1.2.3 → 10203. */
export function versionCode(v: string): string {
  const m = SEMVER.exec(v);
  if (!m) throw new Error(`"${v}" is not semver (X.Y.Z).`);
  return String(Number(m[1]) * 10_000 + Number(m[2]) * 100 + Number(m[3]));
}

/** Los patrones son de LF: con `core.autocrlf` el checkout de Windows trae CRLF y no casarían. */
const lf = (text: string) => text.replace(/\r\n/g, "\n");

/** Lo que cada pieza dice frente a lo que debería decir según VERSION. */
export function checkVersionSync(version: string, read: (path: string) => string): Problem[] {
  if (!SEMVER.test(version)) return [{ rule: "version", message: `VERSION "${version}" is not semver (X.Y.Z).` }];
  return TARGETS.flatMap((t) => {
    const found = t.pattern.exec(lf(read(t.path)));
    const expected = t.render(version);
    if (found?.[0] === expected) return [];
    return [{ rule: "version", message: `${t.path} doesn't match VERSION ${version}${found ? ` (has "${found[0].trim()}")` : ""}. Run: bun scripts/version.ts set ${version}` }];
  });
}

/** Reescribe la versión en todas las piezas. Devuelve los archivos tocados. */
export function setVersion(root: string, version: string): string[] {
  versionCode(version); // valida
  writeFileSync(join(root, "VERSION"), `${version}\n`);
  const touched = new Set<string>(["VERSION"]);
  for (const t of TARGETS) {
    const file = join(root, t.path);
    const raw = readFileSync(file, "utf8");
    const text = lf(raw);
    if (!t.pattern.test(text)) throw new Error(`Can't find the version in ${t.path}.`);
    const out = text.replace(t.pattern, t.render(version));
    writeFileSync(file, raw.includes("\r\n") ? out.replace(/\n/g, "\r\n") : out); // conserva el fin de línea
    touched.add(t.path);
  }
  return [...touched];
}

export function readVersion(root: string): string {
  return readFileSync(join(root, "VERSION"), "utf8").trim();
}

if (import.meta.main) {
  const root = join(import.meta.dir, "..");
  const [cmd, value] = process.argv.slice(2);
  if (cmd === "set" && value) {
    console.log(`Version ${value}: ${setVersion(root, value).join(", ")}`);
  } else {
    const version = readVersion(root);
    const problems = checkVersionSync(version, (p) => readFileSync(join(root, p), "utf8"));
    for (const p of problems) console.error(`✗ ${p.message}`);
    console.log(problems.length ? `Potion ${version}: out of sync.` : `Potion ${version}: every piece matches.`);
    process.exit(problems.length ? 1 : 0);
  }
}
