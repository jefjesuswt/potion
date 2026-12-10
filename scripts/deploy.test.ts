import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backCheck, gateCommands, hasWeb, hubPort, installWebDist, parseArgs, waitForNodes, webDistTarget } from "./deploy.ts";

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

  test("los gates son los del harness: la web excluye e2e/ (Playwright)", () => {
    const repo = mkdtempSync(join(tmpdir(), "potion-deploy-gates-"));
    expect(gateCommands(repo).map((g) => g.cmd)).toEqual([
      ["bun", "scripts/invariants.ts"],
      ["bun", "run", "typecheck"],
      ["bun", "test"],
    ]);
    mkdirSync(join(repo, "web"), { recursive: true });
    writeFileSync(join(repo, "web", "package.json"), "{}");
    expect(gateCommands(repo).map((g) => g.cmd)).toEqual([
      ["bun", "scripts/invariants.ts"],
      ["bun", "run", "typecheck"],
      ["bun", "test"],
      ["bun", "run", "typecheck"],
      ["bun", "test", "src", "scripts"],
    ]);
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
