import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const HUB_DIR = resolve(import.meta.dir, "..");

describe("potion-hub --help", () => {
  test("sale sin arrancar el hub ni crear la base", () => {
    const home = mkdtempSync(join(tmpdir(), "potion-help-"));
    const r = Bun.spawnSync([process.execPath, "src/main.ts", "--help"], {
      cwd: HUB_DIR,
      env: { ...process.env, POTION_HOME: home },
      timeout: 10_000,
    });
    expect(r.exitCode).toBe(0);
    expect(new TextDecoder().decode(r.stdout)).toContain("Uso:");
    expect(existsSync(join(home, "hub.sqlite"))).toBe(false);
  });
});
