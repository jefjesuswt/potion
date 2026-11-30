import { describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";

const BASH = Bun.which("bash") ?? "bash";
const PYTHON3 = Bun.which("python3");
const ROOT = join(import.meta.dir, "../..");
const RUN_SCRIPT = join(ROOT, "skills/control-desktop/scripts/run.sh");
const CAPTURE_SH = join(ROOT, "skills/control-desktop/scripts/capture.sh");
const CAPTURE_PS1 = join(ROOT, "skills/control-desktop/scripts/capture.ps1");

function runSandbox(extraEnv: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "potion-desktop-run-"));
  const log = join(dir, "gradle.log");
  const gradlew = join(dir, "gradlew");
  writeFileSync(gradlew, `#!/usr/bin/env bash\nprintf '%s\\n' "$*" >> "${log}"\n`);
  chmodSync(gradlew, 0o755);

  const run = (args: string[], env: Record<string, string> = {}) => {
    const r = Bun.spawnSync([BASH, RUN_SCRIPT, ...args], {
      cwd: ROOT,
      env: { PATH: [dirname(BASH), "/usr/bin", "/bin"].join(delimiter), POTION_GRADLEW: gradlew, ...extraEnv, ...env },
      stdout: "pipe",
      stderr: "pipe",
    });
    return { code: r.exitCode, out: r.stdout.toString().trim(), err: r.stderr.toString().trim() };
  };
  return { dir, run, calls: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []) };
}

function captureSandbox(clientsJson: string) {
  const dir = mkdtempSync(join(tmpdir(), "potion-desktop-cap-"));
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  const grimLog = join(dir, "grim.log");

  writeFileSync(join(bin, "hyprctl"), `#!/usr/bin/env bash\ncat <<'JSON'\n${clientsJson}\nJSON\n`);
  writeFileSync(
    join(bin, "grim"),
    `#!/usr/bin/env bash\necho "$*" >> "${grimLog}"\nprintf 'PNGDATA' > "$3"\n`,
  );
  chmodSync(join(bin, "hyprctl"), 0o755);
  chmodSync(join(bin, "grim"), 0o755);

  const run = (args: string[] = [], env: Record<string, string> = {}) => {
    const r = Bun.spawnSync([BASH, CAPTURE_SH, ...args], {
      cwd: dir,
      // python3 por su ruta real: en Windows no vive en /usr/bin.
      env: { PATH: [bin, dirname(BASH), ...(PYTHON3 ? [dirname(PYTHON3)] : []), "/usr/bin", "/bin"].join(delimiter), EVIDENCE_DIR: join(dir, "ev"), ...env },
      stdout: "pipe",
      stderr: "pipe",
    });
    return { code: r.exitCode, out: r.stdout.toString().trim(), err: r.stderr.toString().trim() };
  };
  return { run, grimCalls: () => (existsSync(grimLog) ? readFileSync(grimLog, "utf8").trim().split("\n") : []) };
}

describe("control-desktop (scripts)", () => {
  test("run.sh lanza :desktopApp:run con --potion-home o --url/--token y nunca pasa --no-daemon", () => {
    const s = runSandbox();
    const home = join(s.dir, "hub-home");
    mkdirSync(home, { recursive: true });

    expect(s.run(["--potion-home", home]).code).toBe(0);
    expect(s.run([], { POTION_HOME: home }).code).toBe(0);
    expect(s.run(["--url", "ws://127.0.0.1:7399/ws", "--token", "tok"]).code).toBe(0);
    expect(s.run([]).code).toBe(0);

    const calls = s.calls();
    expect(calls[0]).toContain(`:desktopApp:run --args=--potion-home ${home}`);
    expect(calls[1]).toContain(`:desktopApp:run --args=--potion-home ${home}`);
    expect(calls[2]).toContain(":desktopApp:run --args=--url ws://127.0.0.1:7399/ws --token tok");
    expect(calls[3]).toEndWith(":desktopApp:run");
    for (const c of calls) expect(c).not.toContain("--no-daemon");
  });

  test("run.sh rechaza carpeta inexistente u opción desconocida con mensaje claro", () => {
    const s = runSandbox();
    const missing = s.run(["--potion-home", join(s.dir, "no-existe")]);
    expect(missing.code).toBe(1);
    expect(missing.err).toContain("no existe");

    const bad = s.run(["--foo"]);
    expect(bad.code).toBe(1);
    expect(bad.err).toContain("opción desconocida");
  });

  test("capture.sh localiza la ventana en Hyprland, llama a grim con su geometría e imprime la ruta", () => {
    const s = captureSandbox(JSON.stringify([
      { title: "Terminal", mapped: true, at: [0, 0], size: [800, 600] },
      { title: "Potion", mapped: true, at: [100, 50], size: [1280, 820] },
    ]));
    const r = s.run(["tablero"]);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/[\\/]ev\/tablero-\d{8}-\d{6}\.png$/);
    expect(readFileSync(r.out, "utf8")).toBe("PNGDATA");
    expect(s.grimCalls()[0]).toStartWith("-g 100,50 1280x820 ");

    const empty = captureSandbox("[]").run(["tablero"]);
    expect(empty.code).toBe(1);
    expect(empty.err).toContain("no hay ninguna ventana abierta");
  });

  test("capture.ps1 existe con captura de ventana por título y PrintWindow", () => {
    const ps1 = readFileSync(CAPTURE_PS1, "utf8");
    expect(ps1).toContain("$Name");
    expect(ps1).toContain("$Title");
    expect(ps1).toContain("$OutDir");
    expect(ps1).toContain("PrintWindow");
    expect(ps1).toContain("GetWindowRect");
  });
});
