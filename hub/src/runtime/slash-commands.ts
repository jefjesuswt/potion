import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import type { SlashCommand } from "../protocol/index.ts";

/** Dónde busca un runtime sus comandos: carpetas de `<nombre>.md` y carpetas de skills (`<nombre>/SKILL.md`). */
export type CommandSources = { commands: string[]; skills?: string[]; builtins?: SlashCommand[] };

/**
 * Los comandos de barra que un harness entiende en una carpeta: los del proyecto primero (tapan a los
 * globales con el mismo nombre), luego los del usuario, luego los incluidos. Subcarpetas → "a:b", como en Claude Code.
 */
export function scanCommands(src: CommandSources): SlashCommand[] {
  const found = new Map<string, SlashCommand>();
  const add = (c: SlashCommand) => found.has(c.name) || found.set(c.name, c);
  for (const dir of src.commands) for (const file of markdownFiles(dir)) {
    const name = relative(dir, file).replace(/\.md$/i, "").replaceAll("\\", "/").replaceAll("/", ":");
    add({ name, description: frontmatter(file).description ?? "", source: "command" });
  }
  for (const dir of src.skills ?? []) for (const file of markdownFiles(dir, 3).filter((f) => /[\\/]SKILL\.md$/i.test(f))) {
    const meta = frontmatter(file);
    const name = meta.name ?? file.split(/[\\/]/).at(-2)!;
    add({ name, description: meta.description ?? "", source: "skill" });
  }
  for (const b of src.builtins ?? []) add(b);
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Claude Code: .claude/commands y .claude/skills, del proyecto y de ~/.claude. */
export function claudeSources(projectDir: string, home = homedir()): CommandSources {
  return {
    commands: [join(projectDir, ".claude", "commands"), join(home, ".claude", "commands")],
    skills: [join(projectDir, ".claude", "skills"), join(home, ".claude", "skills")],
    builtins: [
      { name: "compact", description: "Summarize the conversation to free context", source: "builtin" },
      { name: "clear", description: "Start the conversation over", source: "builtin" },
    ],
  };
}

/** opencode: .opencode/command(s) del proyecto y ~/.config/opencode. */
export function opencodeSources(projectDir: string, home = homedir()): CommandSources {
  const roots = [join(projectDir, ".opencode"), join(home, ".config", "opencode")];
  return { commands: roots.flatMap((r) => [join(r, "command"), join(r, "commands")]), skills: roots.map((r) => join(r, "skills")) };
}

/** Antigravity (agy): workflows en .agent/workflows del proyecto. ponytail: sin agy instalado aquí, sin probar contra el CLI real. */
export function agySources(projectDir: string): CommandSources {
  return { commands: [join(projectDir, ".agent", "workflows")] };
}

/** "/nombre resto" → { name, args }; null si el texto no empieza por un comando. */
export function parseSlash(text: string): { name: string; args: string } | null {
  const m = /^\/([\w:.-]+)(?:\s+([\s\S]*))?$/.exec(text.trim());
  return m ? { name: m[1]!, args: (m[2] ?? "").trim() } : null;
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
    return n.toLowerCase().endsWith(".md") ? [p] : [];
  });
}

/** `name` y `description` del frontmatter YAML (solo líneas simples `clave: valor`). */
function frontmatter(file: string): { name?: string; description?: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(file, "utf8").slice(0, 4000));
  if (!m) return {};
  const get = (key: string) => new RegExp(`^${key}:\\s*(.+)$`, "m").exec(m[1]!)?.[1]?.trim().replace(/^["']|["']$/g, "");
  return { name: get("name"), description: get("description") };
}
