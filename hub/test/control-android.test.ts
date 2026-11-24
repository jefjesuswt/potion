import { describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";

// Prueba skills/control-android/scripts/android.sh con un adb falso: no toca ningún dispositivo real.
const BASH = Bun.which("bash") ?? "bash";
const SCRIPT = join(import.meta.dir, "../../skills/control-android/scripts/android.sh");

function sandbox(opts: { offline?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "potion-adb-"));
  const bin = join(dir, "bin");
  Bun.spawnSync(["mkdir", "-p", bin]);
  const log = join(dir, "adb.log");
  writeFileSync(
    join(bin, "adb"),
    `#!/usr/bin/env bash
echo "$*" >> "${log}"
case "$*" in
  *get-state*) ${opts.offline ? "exit 1" : 'echo device'} ;;
  *screencap*) printf 'PNGDATA' ;;
  *"uiautomator dump"*) printf '<hierarchy><node text="Entrar"/></hierarchy>UI hierchary dumped to: /dev/tty' ;;
esac
`,
  );
  chmodSync(join(bin, "adb"), 0o755);
  const run = (...args: string[]) => {
    // El bash del sistema (en Windows, el de Git) y sus utilidades; el adb falso, delante.
    const r = Bun.spawnSync([BASH, SCRIPT, ...args], {
      cwd: dir,
      env: { PATH: [bin, dirname(BASH), "/usr/bin", "/bin"].join(delimiter), EVIDENCE_DIR: join(dir, "ev"), ANDROID_SERIAL: "emulator-5556" },
      stdout: "pipe",
      stderr: "pipe",
    });
    return { code: r.exitCode, out: r.stdout.toString().trim(), err: r.stderr.toString().trim() };
  };
  return { dir, run, adbCalls: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []) };
}

describe("control-android (adb falso)", () => {
  test("screenshot guarda la evidencia en EVIDENCE_DIR, siempre con -s del dispositivo indicado, e imprime la ruta", () => {
    const s = sandbox();
    const r = s.run("screenshot", "login");
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/[\\/]ev\/login-\d{8}-\d{6}\.png$/); // en Windows EVIDENCE_DIR trae "\"
    expect(readFileSync(r.out, "utf8")).toBe("PNGDATA");
    expect(s.adbCalls().every((c) => c.startsWith("-s emulator-5556 "))).toBe(true);
  });

  test("ui-dump deja solo el XML (sin el aviso de uiautomator)", () => {
    const s = sandbox();
    const r = s.run("ui-dump");
    expect(readFileSync(r.out, "utf8")).toBe('<hierarchy><node text="Entrar"/></hierarchy>');
  });

  test("sin kvm-turn, take avisa y no falla; sin dispositivo, los comandos fallan con un mensaje claro", () => {
    const s = sandbox();
    const take = s.run("take", "verificar");
    expect(take.code).toBe(0);
    expect(take.err).toContain("kvm-turn no está instalado");

    const off = sandbox({ offline: true });
    const r = off.run("screenshot");
    expect(r.code).toBe(1);
    expect(r.err).toContain("el dispositivo emulator-5556 no está conectado");
  });

  test("tap/text/key traducen a input de adb; un comando desconocido falla y lista los válidos", () => {
    const s = sandbox();
    s.run("tap", "10", "20");
    s.run("text", "hola mundo");
    s.run("key", "KEYCODE_BACK");
    expect(s.adbCalls().filter((c) => c.includes(" input "))).toEqual([
      "-s emulator-5556 shell input tap 10 20",
      "-s emulator-5556 shell input text hola%smundo",
      "-s emulator-5556 shell input keyevent KEYCODE_BACK",
    ]);
    const bad = s.run("volar");
    expect(bad.code).toBe(1);
    expect(bad.err).toContain("comandos: take, release, screenshot");
  });
});
