import { describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";

// The helpers of skills/verify-potion-* (docs/decisions/0045). Without a device or Hyprland they must fail
// fast with a message that says what to do, never hang or touch anything.
const BASH = Bun.which("bash") ?? "bash";
// python3 by its real path: on Windows it does not live in /usr/bin (same fix as the retired control-desktop test).
const PYTHON3 = Bun.which("python3");
const ROOT = join(import.meta.dir, "../..");
const ANDROID = join(ROOT, "skills/verify-potion-android/scripts/potion-android");
const DESKTOP = join(ROOT, "skills/verify-potion-desktop/scripts/potion-desktop");

/** Runs a helper with only the given fake tools on PATH (plus the basic system ones). */
function run(script: string, args: string[], fakes: Record<string, string> = {}) {
  const bin = mkdtempSync(join(tmpdir(), "verify-fakes-"));
  for (const [name, body] of Object.entries(fakes)) {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  }
  const run = mkdtempSync(join(tmpdir(), "verify-run-"));
  const r = Bun.spawnSync([BASH, script, ...args], {
    cwd: ROOT,
    env: { PATH: [bin, dirname(BASH), ...(PYTHON3 ? [dirname(PYTHON3)] : []), "/usr/bin", "/bin"].join(delimiter), POTION_VERIFY_RUN: run, XDG_RUNTIME_DIR: run, HOME: run },
    stdout: "pipe",
    stderr: "pipe",
    timeout: 20_000,
  });
  return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() };
}

describe("verify-potion-* helpers", () => {
  for (const [name, script] of [["android", ANDROID], ["desktop", DESKTOP]] as const) {
    test(`${name}: executable, valid bash, and help lists the commands`, () => {
      expect(statSync(script).mode & 0o111).not.toBe(0);
      expect(Bun.spawnSync([BASH, "-n", script]).exitCode).toBe(0);
      const h = run(script, ["help"]);
      for (const cmd of ["launch", "doctor", "shot", "cleanup", "hub"]) expect(h.out).toContain(cmd);
    });
  }

  test("android: with the emulator off, says to ask the user instead of starting another AVD", () => {
    const r = run(ANDROID, ["doctor"], { adb: "exit 1" });
    expect(r.code).not.toBe(0);
    expect(r.err).toContain("Ask the user to start the shared emulator");
  });

  test("android: tapping a target that is not on screen says how to look", () => {
    const xml = '<hierarchy><node resource-id="board_fab" text="" content-desc="" bounds="[0,0][10,10]" /></hierarchy>';
    const adb = `case "$*" in *get-state*) echo device ;; *boot_completed*) echo 1 ;; *"exec-out cat"*) echo '${xml}' ;; *) : ;; esac`;
    const r = run(ANDROID, ["tap", "pairing_url"], { adb });
    expect(r.code).not.toBe(0);
    expect(r.err).toContain("potion-android tree");
  });

  test("desktop: without Hyprland it refuses to launch (it never opens the app on the user's screen)", () => {
    const r = run(DESKTOP, ["launch", "--no-build"], { hyprctl: "exit 1" });
    expect(r.code).not.toBe(0);
    expect(r.err).toContain("needs Hyprland");
  });

  test("desktop: ctl without a running app says to launch first", () => {
    const r = run(DESKTOP, ["ctl", "tree"]);
    expect(r.code).not.toBe(0);
    expect(r.err).toContain("potion-desktop launch");
  });
});
