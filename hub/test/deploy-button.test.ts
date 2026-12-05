import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DeployLauncher } from "../src/deploy/deploy-launcher.ts";

/** Un POTION_HOME con (o sin) clon de despliegue. */
function home(withRepo = true): string {
  const h = mkdtempSync(join(tmpdir(), "potion-deploybtn-"));
  if (withRepo) {
    mkdirSync(join(h, "deploy", "repo", "scripts"), { recursive: true });
    writeFileSync(join(h, "deploy", "repo", "scripts", "deploy.ts"), "");
  }
  return h;
}

const which = (b: string) => `/usr/bin/${b}`;

describe("botón «Actualizar» (docs/features/actualizar.md)", () => {
  test("comprueba origin/main: cuántos commits faltan y cuál es el último", async () => {
    const calls: string[] = [];
    const exec = async (cmd: string[]) => {
      calls.push(cmd.join(" "));
      if (cmd[1] === "rev-parse") return { ok: true, out: "a1b2c3d" };
      if (cmd[1] === "rev-list") return { ok: true, out: "3" };
      return { ok: true, out: "" };
    };
    const l = new DeployLauncher({ home: home(), which, exec, commit: "77edd7f" });
    expect(l.info()).toMatchObject({ commit: "77edd7f", available: true, behind: null, latest: null, status: null });
    expect(await l.check()).toMatchObject({ behind: 3, latest: "a1b2c3d" });
    expect(calls).toEqual(["git fetch -q origin main", "git rev-parse --short origin/main", "git rev-list --count 77edd7f..origin/main"]);
  });

  test("lanza el script con systemd-run fuera del hub; sin clon no está disponible", () => {
    let launched: string[] = [];
    const h = home();
    new DeployLauncher({ home: h, which, launch: (c) => void (launched = c) }).start(true);
    expect(launched.slice(0, 3)).toEqual(["systemd-run", "--user", "--collect"]);
    expect(launched).toContain(`--working-directory=${join(h, "deploy", "repo")}`);
    expect(launched).toContain(`--setenv=POTION_HOME=${h}`);
    expect(launched.slice(-3)).toEqual(["/usr/bin/bun", "scripts/deploy.ts", "--desktop"]);

    const none = new DeployLauncher({ home: home(false), which, launch: () => {} });
    expect(none.info().available).toBe(false);
    expect(() => none.start()).toThrow("main hub's machine");
  });

  test("no lanza otro si hay uno vivo (lock con un pid que existe) y lee el último status.json", () => {
    const h = home();
    writeFileSync(join(h, "deploy", "lock"), String(process.pid));
    writeFileSync(join(h, "deploy", "status.json"), JSON.stringify({ state: "running", step: "gates", startedAt: 1 }));
    const l = new DeployLauncher({ home: h, which, launch: () => {} });
    expect(() => l.start()).toThrow("already running");
    expect(l.info().status).toMatchObject({ state: "running", step: "gates" });
    writeFileSync(join(h, "deploy", "lock"), "999999999");
    expect(() => l.start()).not.toThrow();
  });
});
