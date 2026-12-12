#!/usr/bin/env bun
/**
 * Invariantes del repo (capa 3, docs/decisions/0025). Cada fallo dice cómo arreglarlo.
 * Uso: `bun scripts/invariants.ts` desde la raíz. Sale con 1 si alguno falla.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { CHANGELOG, checkChangelog } from "./changelog.ts";
import { checkVersionSync, readVersion } from "./version.ts";

export type Problem = { rule: string; message: string };

/** Límite de CLAUDE.md (~300 líneas). */
export const MAX_LINES = 300;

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
  return files.flatMap(({ path, lines }) =>
    lines <= MAX_LINES
      ? []
      : [{ rule: "file-size", message: `${path} has ${lines} lines (over the ${MAX_LINES}-line limit). Split it by responsibility (CLAUDE.md: SRP, no god classes).` }],
  );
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
 * verificadores sepan qué estados probar. Editar archivos existentes no lo exige. Con [feature] (la tarjeta
 * que pasa los gates, POTION_CARD_FEATURE) tiene que ser el suyo, no cualquiera.
 */
export function checkFeatureMap(changes: Change[], feature?: string): Problem[] {
  const added = changes
    .filter((c) => c.status === "A" || c.status === "?")
    .map((c) => uiRelativePath(c.path))
    .filter((p): p is string => p !== null);
  if (!added.length) return [];
  const touched = changes.filter((c) => c.status !== "D" && /^docs\/features\/(?!_template\.md$)[^/]+\.md$/.test(c.path));
  if (feature) {
    if (touched.some((c) => c.path === `docs/features/${feature}.md`)) return [];
    return [
      {
        rule: "feature-map",
        message: `New UI files (${added.join(", ")}) but the card's feature map docs/features/${feature}.md wasn't added or updated. Put the new states and test tags there.`,
      },
    ];
  }
  if (touched.length) return [];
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

export type SourceFile = { path: string; content: string };

export type ImportLang = "kotlin" | "ts" | "rust";

export type ImportRule = {
  id: string;
  prefixes: string[];
  lang: ImportLang;
  isForbidden: (imp: string, filePath: string) => boolean;
  advice: string;
  exceptions?: Record<string, string[]>;
};

const LANG_EXT: Record<ImportLang, string> = { kotlin: ".kt", ts: ".ts", rust: ".rs" };

function resolveTsImport(filePath: string, spec: string): string {
  return spec.startsWith(".") ? posix.normalize(posix.join(posix.dirname(filePath), spec)) : spec;
}

/**
 * Excepciones conocidas de fronteras de módulos que ya existían al activar la regla.
 * No añadir entradas nuevas: arreglar el acoplamiento o extraer el tipo compartido.
 */
export const HUB_DOMAIN_API_EXCEPTIONS: Record<string, string[]> = {
  // EvidenceLinks construye un HttpRoute del servidor HTTP (pendiente de mover el handler a hub/src/api/ o el tipo a hub/src/shared/).
  "hub/src/board/evidence-links.ts": ["../api/http-route.ts"],
};

export const IMPORT_RULES: ImportRule[] = [
  {
    id: "kotlin-shared-no-ui",
    prefixes: ["app/shared/src/"],
    lang: "kotlin",
    isForbidden: (imp) => /^dev\.potion\.ui(\.|$)/.test(imp),
    advice: "app/shared/ must not depend on UI. Move shared types or logic to app/shared/ or invert the dependency.",
  },
  {
    id: "kotlin-ui-no-platform",
    prefixes: ["app/ui/src/"],
    lang: "kotlin",
    isForbidden: (imp) => /^dev\.potion\.(desktop|android)(\.|$)/.test(imp),
    advice: "Common UI (app/ui/) must not depend on dev.potion.desktop or dev.potion.android. Inject platform behavior via an interface or expect/actual.",
  },
  {
    id: "hub-protocol-boundary",
    prefixes: ["hub/src/protocol/"],
    lang: "ts",
    isForbidden: (imp, filePath) =>
      imp !== "zod" && !(imp.startsWith(".") && resolveTsImport(filePath, imp).startsWith("hub/src/protocol/")),
    advice: 'hub/src/protocol/ is the wire contract and may only import from hub/src/protocol/ or "zod". Move implementation dependencies out of protocol/.',
  },
  {
    id: "hub-domain-no-api",
    prefixes: ["hub/src/board/", "hub/src/gates/", "hub/src/personas/", "hub/src/questions/"],
    lang: "ts",
    isForbidden: (imp, filePath) => {
      const target = resolveTsImport(filePath, imp);
      return target === "hub/src/api" || target.startsWith("hub/src/api/");
    },
    exceptions: HUB_DOMAIN_API_EXCEPTIONS,
    advice: "Domain modules (board, gates, personas, questions) must not depend on hub/src/api/. Depend on domain interfaces or move transport wiring to hub/src/api/.",
  },
  {
    id: "gpui-protocol-boundary",
    prefixes: ["gpui/src/protocol/"],
    lang: "rust",
    isForbidden: (imp) => /^crate::(ui|state)(::|$)/.test(imp),
    advice: "gpui/src/protocol/ must stay independent from crate::ui and crate::state. Move UI/state logic out of protocol/.",
  },
];

/** La fila «Agent tasks» enseña el mismo icono en los dos clientes (Layers): si diverge, la tarjeta 92fcd81a vuelve. */
export function checkEntryIcons(files: SourceFile[]): Problem[] {
  const byPath = new Map(files.map((f) => [f.path, f.content]));
  const kt = byPath.get("app/ui/src/commonMain/kotlin/dev/potion/ui/sessions/AgentTasksScreen.kt");
  const rs = byPath.get("gpui/src/ui/sidebar_tasks.rs");
  if (!kt || !rs) return [];
  const norm = (s: string) => s.toLowerCase();
  const ktIcon = /fun AgentTasksRow[\s\S]*?PotionIcons\.(\w+)/.exec(kt)?.[1];
  const rsIcon = /fn agent_tasks_row[\s\S]*?icon\("(\w+)"/.exec(rs)?.[1];
  if (!ktIcon || !rsIcon) {
    return [{ rule: "entry-icons", message: "No encuentro el icono de «Agent tasks» en AgentTasksScreen.kt o sidebar_tasks.rs. Búscalo a mano y fija la paridad." }];
  }
  return norm(ktIcon) === norm(rsIcon)
    ? []
    : [{
      rule: "entry-icons",
      message: `«Agent tasks» usa PotionIcons.${ktIcon} en Android y "${rsIcon}" en GPUI. Igualadlos (componentes.md) y cambiad el otro cliente.`,
    }];
}

/** El hub de prueba del web e2e es hermético: no lee el HOME real ni depende de la RAM de la máquina. Todo spec que levanta un hub (POTION_HOME temporal) tiene que aislar las sesiones sueltas con POTION_LOOSE exactamente "off" (sin esto escanea ~/.claude y ~/.gemini reales y dispara hasta 30 CLIs de opencode: OOM, tarjeta 513ae43a) y desactivar el guarda de RAM con minFreeMemoryMb exactamente 0 (si no, session.start falla con "capacity" cuando la máquina compartida va cargada y el e2e flakea). Se exige el valor, no solo la clave: "on" o 2048 no aíslan. El tope de RSS (< 400 MB tras el seed) lo comprueba hub/test/e2e-hub-memory.test.ts, que sí mide de verdad. */
export function checkE2eHubIsolation(specs: SourceFile[]): Problem[] {
  return specs
    .filter(({ path, content }) => path.startsWith("web/e2e/") && path.endsWith(".spec.ts") && content.includes("POTION_HOME"))
    .flatMap(({ path, content }) => {
      const missing = [
        /POTION_LOOSE["']?\s*:\s*"off"/.test(content) ? null : 'POTION_LOOSE: "off" en el env del spawn',
        /minFreeMemoryMb:\s*0\b/.test(content) ? null : "minFreeMemoryMb: 0 en el config.yaml del hub",
      ].filter((m): m is string => m !== null);
      return missing.length
        ? [{ rule: "e2e-hub-isolation", message: `${path} levanta un hub de prueba (POTION_HOME) sin ${missing.join(" ni ")} (tarjeta 513ae43a).` }]
        : [];
    });
}

function stripComments(content: string, includeSingleQuotes: boolean): string {
  const re = includeSingleQuotes
    ? /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/.*/g
    : /("(?:\\.|[^"\\])*")|\/\*[\s\S]*?\*\/|\/\/.*/g;
  return content.replace(re, (_, str) => str ?? "");
}

function extractImports(content: string, lang: ImportLang): string[] {
  const clean = stripComments(content, lang === "ts");
  const found = new Set<string>();
  if (lang === "kotlin") {
    for (const m of clean.matchAll(/(?:^|[;\n])\s*import\s+([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*(?:\.\*)?)/g)) found.add(m[1]!);
  } else if (lang === "ts") {
    for (const m of clean.matchAll(/(?:^|[;\n])\s*(?:import|export)\s+[^;="'()]+?\s+from\s*["']([^"']+)["']/g)) found.add(m[1]!);
    for (const m of clean.matchAll(/(?:^|[;\n])\s*import\s*["']([^"']+)["']/g)) found.add(m[1]!);
    for (const m of clean.matchAll(/\b(?:import|require)\s*\(\s*["']([^"']+)["']\s*\)/g)) found.add(m[1]!);
  } else {
    for (const m of clean.matchAll(/\bcrate::([A-Za-z_]\w*(?:::[A-Za-z_]\w*)*)/g)) found.add(`crate::${m[1]}`);
    for (let i = 0; (i = clean.indexOf("crate::{", i)) !== -1; ) {
      const boundary = i === 0 || !/\w/.test(clean[i - 1]!);
      i += "crate::{".length;
      if (!boundary) continue;
      let depth = 1, top = "";
      for (; i < clean.length && depth > 0; i++) {
        const ch = clean[i]!;
        if (ch === "{") depth++;
        else if (ch === "}") depth--;
        else if (depth === 1) top += ch;
      }
      for (const part of top.split(",")) {
        const m = /^\s*([A-Za-z_]\w*(?:::[A-Za-z_]\w*)*)/.exec(part);
        if (m) found.add(`crate::${m[1]}`);
      }
    }
  }
  return [...found];
}

/** Comprueba una regla de frontera de imports sobre los archivos fuente. */
export function checkImports(files: SourceFile[], rule: ImportRule): Problem[] {
  const ext = LANG_EXT[rule.lang];
  const problems: Problem[] = [];
  for (const file of files) {
    if (!file.path.endsWith(ext) || !rule.prefixes.some((p) => file.path.startsWith(p))) continue;
    const allowed = rule.exceptions?.[file.path];
    for (const imp of extractImports(file.content, rule.lang)) {
      if (allowed?.includes(imp)) continue;
      if (rule.isForbidden(imp, file.path)) {
        problems.push({ rule: rule.id, message: `${file.path} imports "${imp}". ${rule.advice}` });
      }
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
  const sources = files.map((path) => ({ path, content: readFileSync(path, "utf8") }));
  const sizes = sources.map(({ path, content }) => ({ path, lines: content.split("\n").length - 1 }));
  const featureDocs = git(["ls-files", "--cached", "--others", "--exclude-standard", "--", "docs/features"])
    .split("\n")
    .filter((p) => p.endsWith(".md") && !p.endsWith("/_template.md") && existsSync(p))
    .map((path) => ({ path, content: readFileSync(path, "utf8") }));
  const android = "app/androidApp/src/main";
  const netConfig = join(android, "res/xml/network_security_config.xml");
  const changes = changesSinceMain();
  const e2eSpecs = git(["ls-files", "--cached", "--others", "--exclude-standard", "--", "web/e2e"])
    .split("\n")
    .filter((p) => p.endsWith(".spec.ts") && existsSync(p))
    .map((path) => ({ path, content: readFileSync(path, "utf8") }));
  const problems = [
    ...checkE2eHubIsolation(e2eSpecs),
    ...checkFileSizes(sizes),
    ...IMPORT_RULES.flatMap((rule) => checkImports(sources, rule)),
    ...checkAndroidManifest(readFileSync(join(android, "AndroidManifest.xml"), "utf8"), existsSync(netConfig) ? readFileSync(netConfig, "utf8") : null),
    ...checkEntryIcons(sources),
    ...checkFeatureMap(changes, process.env.POTION_CARD_FEATURE || undefined),
    ...checkFeatureMapDocs(featureDocs),
    ...checkVersionSync(readVersion("."), (path) => readFileSync(path, "utf8")),
    ...checkChangelog(
      changes.filter((c) => isSourceFile(c.path)).map((c) => c.path),
      changes.some((c) => c.path === CHANGELOG),
      existsSync(CHANGELOG) ? readFileSync(CHANGELOG, "utf8") : null,
    ),
  ];
  for (const p of problems) console.error(`✗ [${p.rule}] ${p.message}`);
  if (!problems.length) console.log(`✓ invariants: ${sizes.length} source files, ${IMPORT_RULES.length} boundary rules, ${featureDocs.length} feature maps, Android manifest, feature map gate, version ${readVersion(".")}, changelog`);
  return problems.length ? 1 : 0;
}

if (import.meta.main) process.exit(main());
