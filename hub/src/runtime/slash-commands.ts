import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import type { SlashCommand } from "../protocol/index.ts";

/** Dónde busca un runtime sus comandos: carpetas de `<nombre>.md`/`.toml` y carpetas de skills (`<nombre>/SKILL.md`). */
export type CommandSources = {
  /** Comandos del usuario/globales. */
  commands: string[];
  /** Comandos del proyecto: misma forma, pero se listan como `project`. */
  projectCommands?: string[];
  /** Skills del usuario/globales. */
  skills?: string[];
  /** Skills del proyecto: se listan como `project`. */
  projectSkills?: string[];
  /** Raíces de plugins instalados (con `commands/` y `skills/`): sus nombres van como `plugin:comando`. */
  plugins?: string[];
  builtins?: SlashCommand[];
};

/**
 * Los comandos de barra que un harness entiende en una carpeta: los del proyecto primero (tapan a los
 * globales con el mismo nombre), luego los del usuario, luego los incluidos. Subcarpetas → "a:b", como en Claude Code.
 */
export function scanCommands(src: CommandSources): SlashCommand[] {
  const found = new Map<string, SlashCommand>();
  const add = (c: SlashCommand) => found.has(c.name) || found.set(c.name, c);
  for (const dir of src.projectCommands ?? []) for (const file of commandFiles(dir)) {
    add({ name: relative(dir, file).replace(/\.(md|toml)$/i, "").replaceAll("\\", "/").replaceAll("/", ":"), description: descriptionOf(file), source: "project" });
  }
  for (const dir of src.commands) for (const file of commandFiles(dir)) {
    add({ name: relative(dir, file).replace(/\.(md|toml)$/i, "").replaceAll("\\", "/").replaceAll("/", ":"), description: descriptionOf(file), source: "command" });
  }
  for (const dir of src.skills ?? []) addSkills(dir, "skill", add);
  for (const dir of src.projectSkills ?? []) addSkills(dir, "project", add);
  for (const dir of src.plugins ?? []) addPlugin(dir, add);
  for (const b of src.builtins ?? []) add(b);
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Claude Code: .claude/commands y .claude/skills (proyecto y ~/.claude), más los comandos de los plugins instalados. */
export function claudeSources(projectDir: string, home = homedir()): CommandSources {
  const project = projectDir ? [projectDir] : [];
  return {
    projectCommands: project.map((dir) => join(dir, ".claude", "commands")),
    commands: [join(home, ".claude", "commands")],
    projectSkills: project.map((dir) => join(dir, ".claude", "skills")),
    skills: [join(home, ".claude", "skills")],
    plugins: enabledPluginRoots(join(home, ".claude")),
    builtins: CLAUDE_BUILTINS,
  };
}

/** opencode: .opencode/command(s) del proyecto y ~/.config/opencode, con sus skills. */
export function opencodeSources(projectDir: string, home = homedir()): CommandSources {
  const commands = (root: string) => [join(root, "command"), join(root, "commands")];
  return {
    projectCommands: projectDir ? commands(join(projectDir, ".opencode")) : [],
    commands: commands(join(home, ".config", "opencode")),
    projectSkills: projectDir ? [join(projectDir, ".opencode", "skills")] : [],
    skills: [join(home, ".config", "opencode", "skills")],
    builtins: OPENCODE_BUILTINS,
  };
}

/** Antigravity (agy): workflows en .agent/workflows del proyecto. ponytail: sin agy instalado aquí, sin probar contra el CLI real. */
export function agySources(projectDir: string): CommandSources {
  return { commands: projectDir ? [join(projectDir, ".agent", "workflows")] : [] };
}

/**
 * Los integrados de reserva de Claude (sesión parada, antes de que el SDK mande su lista).
 * La lista viva sale de `supportedCommands()` y quita los de terminal. Aquí solo van los que
 * el SDK ejecuta desde el prompt; los interactivos (/config, /resume, /permissions, /hooks,
 * /mcp, /agents, /export) se dejan fuera y los rechaza la lista viva.
 */
/** Los que el SDK marca como `terminal_slash_commands`: solo tienen sentido en una terminal. */
export const CLAUDE_TERMINAL_COMMANDS: ReadonlySet<string> = new Set(["doctor", "color", "focus", "reload-plugins"]);

export const CLAUDE_BUILTINS: SlashCommand[] = [  { name: "compact", description: "Summarize the conversation to free context", source: "builtin" },
  { name: "clear", description: "Start the conversation over", source: "builtin" },
  { name: "model", description: "Show or change the model", source: "builtin" },
  { name: "cost", description: "Show token usage and cost", source: "builtin" },
  { name: "context", description: "Show what is using the context window", source: "builtin" },
  { name: "memory", description: "Open and edit the memory files", source: "builtin" },
  { name: "usage", description: "Show plan usage and limits", source: "builtin" },
  { name: "help", description: "Show the available commands", source: "builtin" },
  { name: "status", description: "Show the session status", source: "builtin" },
  { name: "init", description: "Create a CLAUDE.md for this project", source: "builtin" },
  { name: "review", description: "Review a pull request", source: "builtin" },
  { name: "code-review", description: "Review the current changes", source: "builtin" },
];

/** Los integrados de opencode que `run` acepta en headless. Los de la TUI (/new, /models, /undo…) no van aquí. */
export const OPENCODE_BUILTINS: SlashCommand[] = [
  { name: "compact", description: "Summarize the conversation to free context", source: "builtin" },
];

/**
 * La lista viva del SDK (nombre, descripción, `builtin`) a nuestro contrato. No dice de dónde
 * sale cada comando, así que se cruza con el escaneo del disco: skill, plugin o comando propio.
 */
export function claudeCommandList(
  commands: { name: string; description: string; builtin?: boolean }[],
  projectDir: string,
  home = homedir(),
  skills?: Iterable<string>,
): SlashCommand[] {
  const knownSkills = new Set(skills ?? []);
  const scanned = new Map(scanCommands(claudeSources(projectDir, home)).map((c) => [c.name, c.source]));
  return commands.map((c) => ({
    name: c.name,
    description: c.description,
    source: c.builtin ? "builtin" : c.name.includes(":") ? "plugin" : knownSkills.has(c.name) ? "skill" : (scanned.get(c.name) ?? "command"),
  }));
}

/** "/nombre resto" → { name, args }; null si el texto no empieza por un comando. */
export function parseSlash(text: string): { name: string; args: string } | null {
  const m = /^\/([\w:.-]+)(?:\s+([\s\S]*))?$/.exec(text.trim());
  return m ? { name: m[1]!, args: (m[2] ?? "").trim() } : null;
}

/** Raíces de plugins bajo `cache/<marketplace>/<plugin>/<versión>`, sin bajar por node_modules. */
export function pluginRoots(cacheDir: string, depth = 5): string[] {
  const out: string[] = [];
  const visit = (dir: string, left: number) => {
    if (left < 0 || !existsSync(dir)) return;
    if (isPluginRoot(dir)) return void out.push(dir);
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const n of names) {
      if (n === "node_modules") continue;
      const p = join(dir, n);
      try {
        if (statSync(p).isDirectory()) visit(p, left - 1);
      } catch {
        // sin permiso o carrera: se ignora
      }
    }
  };
  visit(cacheDir, depth);
  return out;
}

/** Raíces de plugins que Claude tiene activos (`enabledPlugins` de `settings.json`), la última versión de cada uno. */
export function enabledPluginRoots(claudeDir: string): string[] {
  const roots = pluginRoots(join(claudeDir, "plugins", "cache"));
  const enabled = enabledPlugins(join(claudeDir, "settings.json"));
  const chosen = new Map<string, string>();
  for (const root of roots) {
    const key = pluginKey(root);
    if (enabled && !enabled.has(key)) continue;
    const prev = chosen.get(key);
    if (!prev || root.localeCompare(prev, undefined, { numeric: true }) > 0) chosen.set(key, root);
  }
  return [...chosen.values()];
}

function pluginKey(root: string): string {
  const plugin = pluginName(root);
  const parent = basename(dirname(root));
  const marketplace = parent === plugin ? basename(dirname(dirname(root))) : parent;
  return `${plugin}@${marketplace}`;
}

/** `null` si no hay settings: no se filtra (no se inventa que todo esté apagado). */
function enabledPlugins(settingsFile: string): Set<string> | null {
  try {
    const enabled = (JSON.parse(readFileSync(settingsFile, "utf8")) as { enabledPlugins?: Record<string, unknown> }).enabledPlugins;
    if (!enabled || typeof enabled !== "object") return null;
    return new Set(Object.entries(enabled).filter(([, on]) => on === true).map(([key]) => key));
  } catch {
    return null;
  }
}

function isPluginRoot(dir: string): boolean {
  return existsSync(join(dir, ".claude-plugin", "plugin.json")) || existsSync(join(dir, "plugin.json"));
}

function pluginName(root: string): string {
  for (const file of [join(root, ".claude-plugin", "plugin.json"), join(root, "plugin.json")]) {
    try {
      const name = (JSON.parse(readFileSync(file, "utf8")) as { name?: unknown }).name;
      if (typeof name === "string" && name.trim()) return name.trim();
    } catch {
      // manifiesto roto: se usa el nombre de la carpeta
    }
  }
  return basename(root);
}

function addPlugin(root: string, add: (c: SlashCommand) => void): void {
  const plugin = pluginName(root);
  for (const file of commandFiles(join(root, "commands"))) {
    const name = relative(join(root, "commands"), file).replace(/\.(md|toml)$/i, "").replaceAll("\\", "/").replaceAll("/", ":");
    add({ name: `${plugin}:${name}`, description: descriptionOf(file), source: "plugin" });
  }
  const seen = new Set<string>();
  for (const file of skillFiles(join(root, "skills"))) {
    const meta = skillMeta(file);
    if (seen.has(meta.name)) continue;
    seen.add(meta.name);
    add({ name: `${plugin}:${meta.name}`, description: meta.description, source: "plugin" });
  }
}

function addSkills(dir: string, source: SlashCommand["source"], add: (c: SlashCommand) => void): void {
  for (const file of skillFiles(dir)) {
    const meta = skillMeta(file);
    add({ name: meta.name, description: meta.description, source });
  }
}

function skillFiles(dir: string): string[] {
  return markdownFiles(dir, 3).filter((f) => /[\\/]SKILL\.md$/i.test(f));
}

/** `name` y `description` del frontmatter YAML (solo líneas simples `clave: valor`). */
function frontmatter(file: string): { name?: string; description?: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(file, "utf8").slice(0, 4000));
  if (!m) return {};
  const get = (key: string) => new RegExp(`^${key}:\\s*(.+)$`, "m").exec(m[1]!)?.[1]?.trim().replace(/^["']|["']$/g, "");
  return { name: get("name"), description: get("description") };
}

/** Un comando `.toml` de plugin trae `description = "..."`; un `.md`, el frontmatter. */
function descriptionOf(file: string): string {
  if (!/\.toml$/i.test(file)) return frontmatter(file).description ?? "";
  try {
    return /^description\s*=\s*"((?:[^"\\]|\\.)*)"/m.exec(readFileSync(file, "utf8"))?.[1]?.replaceAll('\\"', '"') ?? "";
  } catch {
    return "";
  }
}

function skillMeta(file: string): { name: string; description: string } {
  const meta = frontmatter(file);
  return { name: meta.name ?? basename(join(file, "..")), description: meta.description ?? "" };
}

function commandFiles(dir: string): string[] {
  return markdownFiles(dir, 4).filter((f) => /\.(md|toml)$/i.test(f));
}

function markdownFiles(dir: string, depth = 4): string[] {
  if (depth < 0 || !existsSync(dir)) return [];
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names.flatMap((n) => {
    const p = join(dir, n);
    try {
      if (statSync(p).isDirectory()) return n === "node_modules" ? [] : markdownFiles(p, depth - 1);
    } catch {
      return [];
    }
    return n.toLowerCase().endsWith(".md") || n.toLowerCase().endsWith(".toml") ? [p] : [];
  });
}
