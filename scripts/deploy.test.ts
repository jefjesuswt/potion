import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backCheck, buildDesktop, deploy, gateCommands, hasWeb, hubPort, installDesktop, installWebDist, parseArgs, waitForNodes, webDistTarget } from "./deploy.ts";

describe("deploy", () => {
  test("opciones: por defecto main, gates, reinicio y nodos; los flags apagan o añaden", () => {
    expect(parseArgs([], "/home/u")).toEqual({ ref: "main", bin: "/home/u/.local/bin", gates: true, desktop: false, restart: true, nodes: true, rollback: false });
    expect(parseArgs(["--skip-gates", "--desktop", "--no-restart", "--no-nodes", "--ref", "feat/x", "--bin", "/opt/p"], "/home/u"))
      .toEqual({ ref: "feat/x", bin: "/opt/p", gates: false, desktop: true, restart: false, nodes: false, rollback: false });
    expect(parseArgs(["--rollback"], "/h").rollback).toBe(true);
  });

  test("el puerto del hub sale de config.yaml, o 7317", () => {
    expect(hubPort("host: 0.0.0.0\nport: 7419\n")).toBe(7419);
    expect(hubPort("host: 0.0.0.0\n")).toBe(7317);
    expect(hubPort("")).toBe(7317);
  });

  test("la web viaja con el hub: hasWeb e installWebDist con .prev", () => {
    const repo = mkdtempSync(join(tmpdir(), "potion-deploy-web-"));
    expect(hasWeb(repo)).toBe(false);
    expect(installWebDist(repo, join(repo, "bin"))).toBe(false);
    mkdirSync(join(repo, "web", "dist", "assets"), { recursive: true });
    writeFileSync(join(repo, "web", "package.json"), "{}");
    writeFileSync(join(repo, "web", "dist", "index.html"), "v1");
    expect(hasWeb(repo)).toBe(true);
    const bin = join(repo, "bin");
    expect(installWebDist(repo, bin)).toBe(true);
    expect(readFileSync(join(webDistTarget(bin), "index.html"), "utf8")).toBe("v1");
    writeFileSync(join(repo, "web", "dist", "index.html"), "v2");
    expect(installWebDist(repo, bin)).toBe(true);
    expect(readFileSync(join(webDistTarget(bin), "index.html"), "utf8")).toBe("v2");
    expect(readFileSync(join(`${webDistTarget(bin)}.prev`, "index.html"), "utf8")).toBe("v1");
  });

  test("los gates se leen del harness: parte &&, respeta cwd y sin web salta sus gates", () => {
    const repo = mkdtempSync(join(tmpdir(), "potion-deploy-gates-"));
    mkdirSync(join(repo, ".potion"), { recursive: true });
    writeFileSync(
      join(repo, ".potion", "harness.json"),
      JSON.stringify({
        gates: [
          { name: "invariants", run: "bun scripts/invariants.ts && bun test scripts" },
          { name: "hub typecheck", run: "bunx tsc --noEmit -p .", cwd: "hub" },
          { name: "hub tests", run: "bun test", cwd: "hub" },
          { name: "web typecheck", run: "bunx tsc --noEmit -p .", cwd: "web" },
          { name: "web tests", run: "bun test src scripts", cwd: "web" },
          { name: "web e2e", run: "bunx playwright test", cwd: "web" },
        ],
      }),
    );
    expect(gateCommands(repo).map((g) => g.cmd)).toEqual([
      ["bun", "scripts/invariants.ts"],
      ["bun", "test", "scripts"],
      ["bunx", "tsc", "--noEmit", "-p", "."],
      ["bun", "test"],
    ]);
    expect(gateCommands(repo).map((g) => g.cwd)).toEqual([repo, repo, join(repo, "hub"), join(repo, "hub")]);
    mkdirSync(join(repo, "web"), { recursive: true });
    writeFileSync(join(repo, "web", "package.json"), "{}");
    expect(gateCommands(repo).map((g) => g.cmd)).toEqual([
      ["bun", "scripts/invariants.ts"],
      ["bun", "test", "scripts"],
      ["bunx", "tsc", "--noEmit", "-p", "."],
      ["bun", "test"],
      ["bunx", "tsc", "--noEmit", "-p", "."],
      ["bun", "test", "src", "scripts"],
    ]);
  });

  test("buildDesktop por defecto: release de Tauri con custom-protocol, sin CARGO_TARGET_DIR y con .prev", () => {
    const savedTarget = process.env.CARGO_TARGET_DIR;
    const savedData = process.env.XDG_DATA_HOME;
    delete process.env.CARGO_TARGET_DIR;
    const repo = mkdtempSync(join(tmpdir(), "potion-deploy-desktop-"));
    const dataHome = join(repo, "share");
    process.env.XDG_DATA_HOME = dataHome;
    try {
      const calls: { cmd: string[]; cwd?: string }[] = [];
      const fakeRun = (cmd: string[], cwd?: string) => {
        calls.push({ cmd, cwd });
        if (cmd[0] === "cargo") {
          const out = join(repo, "tauri", "src-tauri", "target", "release");
          mkdirSync(out, { recursive: true });
          writeFileSync(join(out, "potion-tauri"), "tauri binary");
        }
        return "";
      };
      const binary = buildDesktop(repo, fakeRun);
      expect(binary).toBe(join(repo, "tauri", "src-tauri", "target", "release", "potion-tauri"));
      expect(calls).toEqual([
        {
          cmd: ["cargo", "build", "--release", "--features", "tauri/custom-protocol"],
          cwd: join(repo, "tauri", "src-tauri"),
        },
      ]);

      const bin = join(repo, "home", ".local", "bin");
      mkdirSync(bin, { recursive: true });
      writeFileSync(join(bin, "potion-tauri"), "old binary");
      const apps = join(dataHome, "applications");
      mkdirSync(apps, { recursive: true });
      writeFileSync(join(apps, "potion.desktop"), "[Desktop Entry]\nExec=/old/potion-gpui\n");
      expect(installDesktop(binary, bin, fakeRun, dataHome)).toBe(join(bin, "potion-tauri"));
      expect(readFileSync(join(bin, "potion-tauri"), "utf8")).toBe("tauri binary");
      expect(readFileSync(join(bin, "potion-tauri.prev"), "utf8")).toBe("old binary");
      expect(existsSync(join(apps, "potion.desktop"))).toBe(false);
      expect(calls.at(-1)).toEqual({ cmd: [join(bin, "potion-tauri"), "--install-desktop"], cwd: undefined });
    } finally {
      if (savedTarget === undefined) delete process.env.CARGO_TARGET_DIR;
      else process.env.CARGO_TARGET_DIR = savedTarget;
      if (savedData === undefined) delete process.env.XDG_DATA_HOME;
      else process.env.XDG_DATA_HOME = savedData;
    }
  });

  test("deploy({desktop:true}) compila e instala Tauri, no GPUI (cableado completo)", async () => {
    const savedHome = process.env.POTION_HOME;
    const savedTarget = process.env.CARGO_TARGET_DIR;
    const savedData = process.env.XDG_DATA_HOME;
    const home = mkdtempSync(join(tmpdir(), "potion-deploy-e2e-"));
    const repo = mkdtempSync(join(tmpdir(), "potion-deploy-repo-"));
    const dataHome = join(home, "share");
    process.env.POTION_HOME = join(home, "potion");
    process.env.XDG_DATA_HOME = dataHome;
    delete process.env.CARGO_TARGET_DIR;
    try {
      const calls: { cmd: string[]; cwd?: string }[] = [];
      const bin = join(home, ".local", "bin");
      mkdirSync(bin, { recursive: true });
      writeFileSync(join(bin, "potion-tauri"), "old tauri");
      const apps = join(dataHome, "applications");
      mkdirSync(apps, { recursive: true });
      writeFileSync(join(apps, "potion.desktop"), "[Desktop Entry]\nExec=/usr/bin/potion-gpui\n");
      const fakeRun = (cmd: string[], cwd?: string) => {
        calls.push({ cmd, cwd });
        if (cmd[0] === "git" && cmd[1] === "rev-parse") return "abc123";
        if (cmd[0] === "cargo") {
          const out = join(repo, "tauri", "src-tauri", "target", "release");
          mkdirSync(out, { recursive: true });
          writeFileSync(join(out, "potion-tauri"), "new tauri");
        }
        if (cmd[0] === join(bin, "potion-hub.new") && cmd[1] === "--version") return "abc123";
        return "";
      };
      const fakeBuildHub = (_repo: string, outfile: string, _commit: string) => writeFileSync(outfile, "new hub");
      const opts = parseArgs(["--desktop", "--skip-gates", "--no-restart", "--no-nodes"], home);
      const status = await deploy(opts, repo, { run: fakeRun, buildHub: fakeBuildHub });
      expect(status.state).toBe("done");
      const cargo = calls.filter((c) => c.cmd[0] === "cargo");
      expect(cargo).toEqual([
        {
          cmd: ["cargo", "build", "--release", "--features", "tauri/custom-protocol"],
          cwd: join(repo, "tauri", "src-tauri"),
        },
      ]);
      expect(calls.some((c) => `${c.cmd.join(" ")} ${c.cwd ?? ""}`.includes("gpui"))).toBe(false);
      expect(readFileSync(join(bin, "potion-tauri"), "utf8")).toBe("new tauri");
      expect(readFileSync(join(bin, "potion-tauri.prev"), "utf8")).toBe("old tauri");
      expect(calls.some((c) => c.cmd.join(" ") === `${join(bin, "potion-tauri")} --install-desktop`)).toBe(true);
      expect(existsSync(join(apps, "potion.desktop"))).toBe(false);
    } finally {
      if (savedHome === undefined) delete process.env.POTION_HOME;
      else process.env.POTION_HOME = savedHome;
      if (savedTarget === undefined) delete process.env.CARGO_TARGET_DIR;
      else process.env.CARGO_TARGET_DIR = savedTarget;
      if (savedData === undefined) delete process.env.XDG_DATA_HOME;
      else process.env.XDG_DATA_HOME = savedData;
    }
  });

  test("si falla --install-desktop el hub en disco queda como estaba", async () => {
    const savedHome = process.env.POTION_HOME;
    const savedTarget = process.env.CARGO_TARGET_DIR;
    const savedData = process.env.XDG_DATA_HOME;
    const home = mkdtempSync(join(tmpdir(), "potion-deploy-fail-"));
    const repo = mkdtempSync(join(tmpdir(), "potion-deploy-fail-repo-"));
    const dataHome = join(home, "share");
    process.env.POTION_HOME = join(home, "potion");
    process.env.XDG_DATA_HOME = dataHome;
    delete process.env.CARGO_TARGET_DIR;
    try {
      const bin = join(home, ".local", "bin");
      mkdirSync(bin, { recursive: true });
      writeFileSync(join(bin, "potion-hub"), "old hub");
      writeFileSync(join(bin, "potion-hub.prev"), "older hub");
      const fakeRun = (cmd: string[]) => {
        if (cmd[0] === "git" && cmd[1] === "rev-parse") return "abc123";
        if (cmd[0] === "cargo") {
          const out = join(repo, "tauri", "src-tauri", "target", "release");
          mkdirSync(out, { recursive: true });
          writeFileSync(join(out, "potion-tauri"), "new tauri");
        }
        if (cmd[0] === join(bin, "potion-hub.new") && cmd[1] === "--version") return "abc123";
        if (cmd[0] === join(bin, "potion-tauri") && cmd[1] === "--install-desktop") throw new Error("no DISPLAY");
        return "";
      };
      const fakeBuildHub = (_repo: string, outfile: string) => writeFileSync(outfile, "new hub");
      const opts = parseArgs(["--desktop", "--skip-gates", "--no-restart", "--no-nodes"], home);
      const status = await deploy(opts, repo, { run: fakeRun, buildHub: fakeBuildHub });
      expect(status).toMatchObject({ state: "failed", step: "install" });
      expect(readFileSync(join(bin, "potion-hub"), "utf8")).toBe("old hub");
      expect(readFileSync(join(bin, "potion-hub.prev"), "utf8")).toBe("older hub");
      expect(existsSync(join(bin, "potion-hub.new"))).toBe(true);
    } finally {
      if (savedHome === undefined) delete process.env.POTION_HOME;
      else process.env.POTION_HOME = savedHome;
      if (savedTarget === undefined) delete process.env.CARGO_TARGET_DIR;
      else process.env.CARGO_TARGET_DIR = savedTarget;
      if (savedData === undefined) delete process.env.XDG_DATA_HOME;
      else process.env.XDG_DATA_HOME = savedData;
    }
  });

  test("rollback restaura los .prev y devuelve el potion.desktop de GPUI apartado", async () => {
    const savedHome = process.env.POTION_HOME;
    const savedData = process.env.XDG_DATA_HOME;
    const home = mkdtempSync(join(tmpdir(), "potion-deploy-rollback-"));
    const repo = mkdtempSync(join(tmpdir(), "potion-deploy-rollback-repo-"));
    const dataHome = join(home, "share");
    process.env.POTION_HOME = join(home, "potion");
    process.env.XDG_DATA_HOME = dataHome;
    try {
      const bin = join(home, ".local", "bin");
      mkdirSync(bin, { recursive: true });
      writeFileSync(join(bin, "potion-hub"), "new hub");
      writeFileSync(join(bin, "potion-hub.prev"), "old hub");
      writeFileSync(join(bin, "potion-tauri"), "new tauri");
      writeFileSync(join(bin, "potion-tauri.prev"), "old tauri");
      const apps = join(dataHome, "applications");
      mkdirSync(apps, { recursive: true });
      writeFileSync(join(apps, "potion.desktop.prev"), "[Desktop Entry]\nExec=/old/potion-gpui\n");
      const status = await deploy(
        { ref: "main", bin, gates: false, desktop: false, restart: false, nodes: false, rollback: true },
        repo,
        { run: () => "", buildHub: () => {} },
      );
      expect(status.state).toBe("done");
      expect(readFileSync(join(bin, "potion-hub"), "utf8")).toBe("old hub");
      expect(readFileSync(join(bin, "potion-tauri"), "utf8")).toBe("old tauri");
      expect(readFileSync(join(apps, "potion.desktop"), "utf8")).toContain("potion-gpui");
    } finally {
      if (savedHome === undefined) delete process.env.POTION_HOME;
      else process.env.POTION_HOME = savedHome;
      if (savedData === undefined) delete process.env.XDG_DATA_HOME;
      else process.env.XDG_DATA_HOME = savedData;
    }
  });

  test("contra el harness real: la web no corre `bun test` a secas, invariants trae `bun test scripts` y no hay Gradle", () => {
    const repo = join(import.meta.dir, "..");
    const cmds = gateCommands(repo).map((g) => g.cmd);
    expect(cmds).toContainEqual(["bun", "test", "src", "scripts"]);
    expect(cmds).toContainEqual(["bun", "test", "scripts"]);
    expect(cmds.filter((c) => c.length === 2 && c[0] === "bun" && c[1] === "test")).toEqual([["bun", "test"]]);

    // El harness real tiene 7 gates y ninguno de Gradle (ahorra RAM).
    const harness = JSON.parse(readFileSync(join(repo, ".potion", "harness.json"), "utf8")) as { gates: { name: string }[] };
    expect(harness.gates).toHaveLength(7);
    expect(harness.gates.some((g) => g.name === "app shared tests")).toBe(false);
  });
});

describe("deploy: esperas tras el reinicio", () => {
  test("despliegue: vale el hub con el commit nuevo; rollback: el que vuelve tras caerse, diga commit o no", () => {
    const deploy = backCheck(false, "abc");
    expect(deploy({ up: true, commit: "old" })).toBe(false);
    expect(deploy({ up: false })).toBe(false);
    expect(deploy({ up: true, commit: "abc" })).toBe(true);
    const rollback = backCheck(true, undefined);
    expect(rollback({ up: true, commit: "abc" })).toBe(false); // aún el de antes: no se ha caído
    expect(rollback({ up: false })).toBe(false);
    expect(rollback({ up: true })).toBe(true); // un hub anterior a 0050 vuelve sin commit
  });

  test("rollback tras systemctl restart: la caída ya pasó, y el primer hub que responde vale", () => {
    const rollback = backCheck(true, undefined);
    rollback({ up: false }); // lo marca restartHub al usar systemctl
    expect(rollback({ up: true, commit: "old" })).toBe(true);
  });

  test("los nodos que estaban en línea vuelven antes de actualizarlos; si no, se sigue al cumplir el plazo", async () => {
    const seen: string[][] = [[], ["laptop"], ["laptop", "mini"]];
    let calls = 0;
    await waitForNodes(["laptop", "mini"], async () => seen[Math.min(calls++, 2)], 1000, 1);
    expect(calls).toBe(3);
    const t = Date.now();
    await waitForNodes(["laptop"], async () => [], 50, 10);
    expect(Date.now() - t).toBeLessThan(500);
  });
});
