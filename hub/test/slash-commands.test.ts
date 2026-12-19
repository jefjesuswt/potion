import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agySources, claudeCommandList, claudeSources, opencodeSources, parseSlash, pluginRoots, scanCommands } from "../src/runtime/slash-commands.ts";

function temp(): string {
  return mkdtempSync(join(tmpdir(), "potion-slash-"));
}

function file(path: string, body: string): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, body);
}

const md = (description: string) => `---\ndescription: ${description}\n---\n\nHaz lo que diga el comando.\n`;
const skill = (name: string, description: string) => `---\nname: ${name}\ndescription: ${description}\n---\n\nSkill.\n`;

describe("parseSlash", () => {
  test("solo un comando al principio, con o sin argumentos", () => {
    expect(parseSlash("/compact")).toEqual({ name: "compact", args: "" });
    expect(parseSlash("  /review arregla el bug  ")).toEqual({ name: "review", args: "arregla el bug" });
    expect(parseSlash("/plugin:skill")).toEqual({ name: "plugin:skill", args: "" });
    expect(parseSlash("hola /compact")).toBeNull();
    expect(parseSlash("/tmp/archivo es esto")).toBeNull();
    expect(parseSlash("")).toBeNull();
  });
});

describe("scanCommands", () => {
  test("proyecto, usuario, skills e integrados; el proyecto tapa al global con el mismo nombre", () => {
    const project = temp();
    const home = temp();
    file(join(project, ".claude", "commands", "deploy.md"), md("del proyecto"));
    file(join(home, ".claude", "commands", "deploy.md"), md("del usuario"));
    file(join(home, ".claude", "commands", "sub", "deep.md"), md("subcarpeta"));
    file(join(project, ".claude", "skills", "caveman", "SKILL.md"), skill("caveman", "hablar corto"));
    file(join(home, ".claude", "skills", "find-skills", "SKILL.md"), skill("find-skills", "buscar skills"));

    const list = scanCommands(claudeSources(project, home));
    const by = Object.fromEntries(list.map((c) => [c.name, c]));

    expect(by.deploy).toMatchObject({ description: "del proyecto", source: "project" });
    expect(by["sub:deep"]).toMatchObject({ source: "command" });
    expect(by.caveman).toMatchObject({ description: "hablar corto", source: "project" });
    expect(by["find-skills"]).toMatchObject({ description: "buscar skills", source: "skill" });
    expect(by.compact).toMatchObject({ source: "builtin" });
    expect(list.map((c) => c.name)).toEqual([...list.map((c) => c.name)].sort());
  });


  test("sin proyecto no escanea comandos del proyecto: solo globales e integrados", () => {
    const home = temp();
    file(join(home, ".claude", "commands", "global.md"), md("global"));
    const list = scanCommands(claudeSources("", home));
    expect(list.map((c) => c.name)).toContain("global");
    expect(list.map((c) => c.name)).toContain("compact");
    expect(list.every((c) => c.source !== "project")).toBe(true);
    expect(scanCommands(opencodeSources("", home)).every((c) => c.source !== "project")).toBe(true);
    expect(scanCommands(agySources(""))).toEqual([]);
  });

  test("plugins instalados: comandos .md/.toml y skills con prefijo plugin:nombre", () => {
    const home = temp();
    const project = temp();
    const root = join(home, ".claude", "plugins", "cache", "market", "foo", "1.0");
    file(join(root, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "foo" }));
    file(join(root, "commands", "bar.md"), md("comando del plugin"));
    file(join(root, "commands", "qux.toml"), 'description = "comando toml"\nprompt = "hazlo"\n');
    file(join(root, "skills", "baz", "SKILL.md"), skill("baz", "skill del plugin"));

    expect(pluginRoots(join(home, ".claude", "plugins", "cache"))).toEqual([root]);
    const by = Object.fromEntries(scanCommands(claudeSources(project, home)).map((c) => [c.name, c]));
    expect(by["foo:bar"]).toMatchObject({ description: "comando del plugin", source: "plugin" });
    expect(by["foo:qux"]).toMatchObject({ description: "comando toml", source: "plugin" });
    expect(by["foo:baz"]).toMatchObject({ description: "skill del plugin", source: "plugin" });
  });

  test("opencode: command(s) del proyecto y del usuario, y sus skills", () => {
    const project = temp();
    const home = temp();
    file(join(project, ".opencode", "command", "propio.md"), md("propio"));
    file(join(home, ".config", "opencode", "commands", "global.md"), md("global"));
    file(join(home, ".config", "opencode", "skills", "short", "SKILL.md"), skill("short", "skill global"));

    const by = Object.fromEntries(scanCommands(opencodeSources(project, home)).map((c) => [c.name, c]));
    expect(by.propio).toMatchObject({ source: "project" });
    expect(by.global).toMatchObject({ source: "command" });
    expect(by.short).toMatchObject({ source: "skill" });
    expect(by.compact).toMatchObject({ source: "builtin" });
    expect(by.new).toBeUndefined();
    expect(by.undo).toBeUndefined();
  });

  test("plugins: solo los activos en settings y la última versión de la caché", () => {
    const project = temp();
    const home = temp();
    const cache = join(home, ".claude", "plugins", "cache", "market");
    file(join(home, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: { "foo@market": true, "bar@market": false } }));
    for (const version of ["1.0.0", "2.0.0"]) {
      file(join(cache, "foo", version, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "foo" }));
      file(join(cache, "foo", version, "commands", version.startsWith("1") ? "old.md" : "new.md"), md("foo"));
    }
    file(join(cache, "bar", "1.0.0", ".claude-plugin", "plugin.json"), JSON.stringify({ name: "bar" }));
    file(join(cache, "bar", "1.0.0", "commands", "hidden.md"), md("bar"));

    const by = Object.fromEntries(scanCommands(claudeSources(project, home)).map((c) => [c.name, c]));
    expect(by["foo:new"]).toMatchObject({ source: "plugin" });
    expect(by["foo:old"]).toBeUndefined();
    expect(by["bar:hidden"]).toBeUndefined();
  });
});

describe("claudeCommandList", () => {
  test("cruza la lista viva del SDK con el disco: builtin, proyecto, skill, plugin y desconocido", () => {
    const project = temp();
    const home = temp();
    file(join(project, ".claude", "commands", "review.md"), md("del proyecto"));
    file(join(home, ".claude", "skills", "caveman", "SKILL.md"), skill("caveman", "hablar corto"));

    const list = claudeCommandList(
      [
        { name: "compact", description: "compacta", builtin: true },
        { name: "review", description: "revisa", builtin: false },
        { name: "caveman", description: "corto", builtin: false },
        { name: "ponytail:review", description: "plugin", builtin: false },
        { name: "mystery", description: "no está en disco", builtin: false },
      ],
      project,
      home,
      ["caveman"],
    );
    const by = Object.fromEntries(list.map((c) => [c.name, c.source]));
    expect(by).toEqual({ compact: "builtin", review: "project", caveman: "skill", "ponytail:review": "plugin", mystery: "command" });
  });
});
