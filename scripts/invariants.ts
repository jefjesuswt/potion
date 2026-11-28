#!/usr/bin/env bun
/**
 * Invariantes del repo (capa 3, docs/decisions/0025). Cada fallo dice cómo arreglarlo.
 * Uso: `bun scripts/invariants.ts` desde la raíz. Sale con 1 si alguno falla.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkHarnessMatchesCiFiles } from "./harness-matches-ci.ts";

export type Problem = { rule: string; message: string };

/** Límite de CLAUDE.md (~300 líneas). */
export const MAX_LINES = 300;

/**
 * Archivos que ya pasaban del límite cuando entró la regla: pueden encoger, no crecer. Si partes uno,
 * baja o quita su entrada.
 */
export const OVERSIZED: Record<string, number> = {
  "hub/src/sessions/session-service.ts": 331,
  "app/ui/src/commonMain/kotlin/dev/potion/ui/app/PotionApp.kt": 343,
  "app/ui/src/commonMain/kotlin/dev/potion/ui/markdown/MarkdownParser.kt": 374,
  "app/ui/src/commonMain/kotlin/dev/potion/ui/markdown/MarkdownText.kt": 313,
};

/** Código de producción que cuenta para el límite (los tests y lo generado, no). */
export function isSourceFile(path: string): boolean {
  if (/(^|\/)(build|node_modules|target)\//.test(path) || /\/src\/\w*[Tt]est\//.test(path) || /(Test\.kt|\.test\.ts|_test\.rs)$/.test(path)) return false;
  return (
    (path.startsWith("hub/src/") && path.endsWith(".ts")) ||
    (path.startsWith("app/") && path.endsWith(".kt") && path.includes("/src/")) ||
    ((path.startsWith("gpui/") || path.startsWith("desktop-gpui/")) && path.includes("/src/") && path.endsWith(".rs"))
  );
}

export function checkFileSizes(files: { path: string; lines: number }[]): Problem[] {
  return files.flatMap(({ path, lines }) => {
    const max = OVERSIZED[path] ?? MAX_LINES;
    if (lines <= max) return [];
    const why = OVERSIZED[path] ? `already over the limit and can't grow past ${max}` : `over the ${MAX_LINES}-line limit`;
    return [{ rule: "file-size", message: `${path} has ${lines} lines (${why}). Split it by responsibility (CLAUDE.md: SRP, no god classes).` }];
  });
}

/** Lo que el móvil necesita para hablar con el hub en la red local (Android 17) y sin TLS por Tailscale/localhost. */
export function checkAndroidManifest(manifest: string, networkConfig: string | null): Problem[] {
  const problems: Problem[] = [];
  const need = (ok: boolean, message: string) => ok || problems.push({ rule: "android", message });
  need(manifest.includes("android.permission.INTERNET"), "AndroidManifest.xml lost the INTERNET permission. Put back <uses-permission android:name=\"android.permission.INTERNET\" />.");
  need(
    manifest.includes("android.permission.ACCESS_LOCAL_NETWORK"),
    "AndroidManifest.xml lost ACCESS_LOCAL_NETWORK: on Android 17 the app can't reach the hub on the LAN without it. Put back <uses-permission android:name=\"android.permission.ACCESS_LOCAL_NETWORK\" />.",
  );
  need(manifest.includes('android:networkSecurityConfig="@xml/network_security_config"'), 'The <application> must keep android:networkSecurityConfig="@xml/network_security_config" (ws:// to the hub).');
  need(networkConfig !== null, "res/xml/network_security_config.xml is missing. Restore it: the hub speaks ws:// over Tailscale or localhost.");
  if (networkConfig !== null) need(/cleartextTrafficPermitted="true"/.test(networkConfig), 'network_security_config.xml must allow cleartext (cleartextTrafficPermitted="true"): the hub speaks ws://.');
  return problems;
}

/** Un cambio: estado de git (A añadido, M cambiado, D borrado, ? sin seguimiento) y ruta. */
export type Change = { status: string; path: string };

const UI_ROOTS = [
  { prefix: "app/ui/src/commonMain/", ext: ".kt" },
  { prefix: "gpui/src/", ext: ".rs" },
  { prefix: "desktop-gpui/src/", ext: ".rs" },
];

function uiRelativePath(path: string): string | null {
  if (path.endsWith("_test.rs")) return null;
  const root = UI_ROOTS.find((r) => path.startsWith(r.prefix) && path.endsWith(r.ext));
  return root ? path.slice(root.prefix.length) : null;
}

/**
 * Pantallas o componentes nuevos de UI tienen que llevar su feature map (docs/features/), para que los
 * verificadores sepan qué estados probar. Editar archivos existentes no lo exige.
 */
export function checkFeatureMap(changes: Change[]): Problem[] {
  const added = changes
    .filter((c) => c.status === "A" || c.status === "?")
    .map((c) => uiRelativePath(c.path))
    .filter((p): p is string => p !== null);
  if (!added.length) return [];
  const documented = changes.some((c) => c.status !== "D" && /^docs\/features\/(?!_template\.md$)[^/]+\.md$/.test(c.path));
  if (documented) return [];
  return [
    {
      rule: "feature-map",
      message: `New UI files without a feature map: ${added.join(", ")}. Add or update docs/features/<feature>.md (template: docs/features/_template.md) with its states and test tags.`,
    },
  ];
}

/** Cada feature map en docs/features/ debe declarar propósito y al menos un estado en su tabla (contrato Android/GPUI). */
export function checkFeatureMapDocs(docs: { path: string; content: string }[]): Problem[] {
  const problems: Problem[] = [];
  for (const { path, content } of docs) {
    if (path.endsWith("/_template.md") || path === "_template.md") continue;
    if (!/^## Propósito\s*$/m.test(content)) {
      problems.push({ rule: "feature-map-doc", message: `${path} is missing "## Propósito".` });
    }
    const statesMatch = /^## Estados esperados\s*$/m.exec(content);
    if (!statesMatch) {
      problems.push({ rule: "feature-map-doc", message: `${path} is missing "## Estados esperados".` });
      continue;
    }
    const after = content.slice(statesMatch.index + statesMatch[0].length);
    const nextHeading = /^## /m.exec(after);
    const section = nextHeading ? after.slice(0, nextHeading.index) : after;
    const rows = section.split("\n").map((l) => l.trim()).filter((l) => /^\|.+\|$/.test(l));
    const sepIdx = rows.findIndex((r) => /^\|(?:\s*:?-+:?\s*\|)+$/.test(r));
    if (sepIdx <= 0 || rows.slice(sepIdx + 1).length === 0) {
      problems.push({ rule: "feature-map-doc", message: `${path} needs at least one state row in the "## Estados esperados" table.` });
    }
  }
  return problems;
}

function git(args: string[]): string {
  const r = Bun.spawnSync(["git", ...args], { stdout: "pipe", stderr: "pipe" });
  return r.exitCode === 0 ? r.stdout.toString() : "";
}

/** Cambios respecto a main (lo que lleva la rama + lo que aún no se ha commiteado). */
function changesSinceMain(): Change[] {
  const base = ["main", "origin/main"].map((ref) => git(["merge-base", "HEAD", ref]).trim()).find(Boolean) ?? "HEAD";
  const tracked = git(["diff", "--name-status", "--no-renames", base]).split("\n").filter(Boolean).map((l) => {
    const [status, path] = l.split("\t");
    return { status: status!.charAt(0), path: path! };
  });
  const untracked = git(["ls-files", "--others", "--exclude-standard"]).split("\n").filter(Boolean).map((path) => ({ status: "?", path }));
  return [...tracked, ...untracked];
}

function main(): number {
  const files = git(["ls-files", "--cached", "--others", "--exclude-standard"]).split("\n").filter(isSourceFile).filter((p) => existsSync(p));
  const sizes = files.map((path) => ({ path, lines: readFileSync(path, "utf8").split("\n").length - 1 }));
  const featureDocs = git(["ls-files", "--cached", "--others", "--exclude-standard", "--", "docs/features"])
    .split("\n")
    .filter((p) => p.endsWith(".md") && !p.endsWith("/_template.md") && existsSync(p))
    .map((path) => ({ path, content: readFileSync(path, "utf8") }));
  const android = "app/androidApp/src/main";
  const netConfig = join(android, "res/xml/network_security_config.xml");
  const problems = [
    ...checkFileSizes(sizes),
    ...checkAndroidManifest(readFileSync(join(android, "AndroidManifest.xml"), "utf8"), existsSync(netConfig) ? readFileSync(netConfig, "utf8") : null),
    ...checkFeatureMap(changesSinceMain()),
    ...checkFeatureMapDocs(featureDocs),
    ...checkHarnessMatchesCiFiles(),
  ];
  for (const p of problems) console.error(`✗ [${p.rule}] ${p.message}`);
  if (!problems.length) console.log(`✓ invariants: ${sizes.length} source files, ${featureDocs.length} feature maps, Android manifest, feature map gate, CI sync`);
  return problems.length ? 1 : 0;
}

if (import.meta.main) process.exit(main());
