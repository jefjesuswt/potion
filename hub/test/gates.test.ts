import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gatesPassed } from "../src/board/card-rules.ts";
import { commandOf, OUTPUT_TAIL, runGates, type Spawn, type SpawnResult } from "../src/gates/gate-runner.ts";
import { harnessFile, parseHarness, type Harness } from "../src/gates/harness.ts";
import { workspaceFingerprint } from "../src/gates/workspace-fingerprint.ts";
import type { Card, HarnessRunResult } from "../src/protocol/index.ts";
import { runCommand } from "../src/shared/run-command.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

const harness = (...names: string[]): Harness => ({ gates: names.map((name) => ({ name, run: `echo ${name}`, timeoutSec: 60, on: ["review" as const] })) });

/** Spawn falso: responde por nombre de gate (el último argumento del comando lo lleva). */
const scripted = (answers: Record<string, SpawnResult>): Spawn & { calls: string[] } => {
  const calls: string[] = [];
  const spawn = (async (cmd: string[]): Promise<SpawnResult> => {
    const name = cmd.at(-1)!.replace(/^echo /, "");
    calls.push(name);
    return answers[name] ?? { exitCode: 0, output: "" };
  }) as unknown as Spawn & { calls: string[] };
  spawn.calls = calls;
  return spawn;
};

describe("gate-runner", () => {
  test("para en el primero que falla y guarda el final de su salida", async () => {
    const spawn = scripted({ unit: { exitCode: 1, output: "x".repeat(OUTPUT_TAIL) + "AssertionError: 2 != 3" } });
    const seen: string[][] = [];
    const r = await runGates(harness("build", "unit", "e2e"), "/p", spawn, (steps) => seen.push(steps.map((s) => s.status)));
    expect(r.passed).toBe(false);
    expect(spawn.calls).toEqual(["build", "unit"]);
    expect(r.steps.map((s) => s.status)).toEqual(["passed", "failed", "pending"]);
    expect(r.steps[1]!.output).toStartWith("Exit code 1.");
    expect(r.steps[1]!.output).toEndWith("AssertionError: 2 != 3");
    expect(seen[0]).toEqual(["running", "pending", "pending"]); // en vivo
  });

  test("un gate que se pasa de tiempo cuenta como fallo y lo dice", async () => {
    const r = await runGates(harness("e2e"), "/p", scripted({ e2e: { exitCode: null, output: "" } }));
    expect(r.steps[0]).toMatchObject({ status: "failed" });
    expect(r.steps[0]!.output).toStartWith("Timed out after 60s.");
  });

  test("una cadena va a una shell POSIX si la hay (también en Windows); si no, a cmd; una lista, tal cual", () => {
    const gate = { name: "t", run: "./gradlew test", timeoutSec: 1, on: ["review" as const] };
    const only = (found: Record<string, string>) => (bin: string) => found[bin] ?? null;
    expect(commandOf(gate, only({ sh: "/bin/sh" }), "linux")).toEqual(["/bin/sh", "-c", "./gradlew test"]);
    expect(commandOf(gate, only({ bash: "C:/Git/bin/bash.exe" }), "win32")).toEqual(["C:/Git/bin/bash.exe", "-c", "./gradlew test"]);
    expect(commandOf(gate, only({}), "win32")).toEqual(["cmd", "/c", "./gradlew test"]);
    expect(commandOf({ ...gate, run: ["bun", "test"] })).toEqual(["bun", "test"]);
  });

  test("ejecuta procesos de verdad y lee su código de salida", async () => {
    const { bunSpawn } = await import("../src/gates/gate-runner.ts");
    const ok = await bunSpawn(["bun", "-e", "console.log('hola')"], process.cwd(), 30_000);
    const ko = await bunSpawn(["bun", "-e", "console.error('mal'); process.exit(3)"], process.cwd(), 30_000);
    expect(ok).toMatchObject({ exitCode: 0 });
    expect(ok.output).toContain("hola");
    expect(ko).toMatchObject({ exitCode: 3 });
    expect(ko.output).toContain("mal");
  });
});

describe("harness.json", () => {
  test("valida con un error que dice qué falta", () => {
    expect(() => parseHarness('{"gates":[]}', "h.json")).toThrow(/gates/);
    expect(() => parseHarness("{", "h.json")).toThrow(/valid JSON/);
    expect(parseHarness('{"gates":[{"name":"t","run":"bun test"}]}', "h.json").gates[0]!.timeoutSec).toBe(600);
  });
});

/** Un repo git con un commit, para la huella. */
function gitRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "potion-gates-"));
  const git = (...args: string[]) => runCommand(["git", "-c", "user.email=t@t", "-c", "user.name=t", ...args], dir);
  git("init", "-q");
  writeFileSync(join(dir, "a.txt"), "uno\n");
  git("add", ".");
  git("commit", "-qm", "init");
  return dir;
}

describe("huella y regla → review", () => {
  test("cambia si cambia el código, no si se añade evidencia en .potion/", () => {
    const dir = gitRepo();
    const before = workspaceFingerprint(dir, runCommand);
    expect(before).toBeString();
    mkdirSync(join(dir, ".potion", "runs"), { recursive: true });
    writeFileSync(join(dir, ".potion", "runs", "shot.png"), "png");
    expect(workspaceFingerprint(dir, runCommand)).toBe(before!);
    writeFileSync(join(dir, "a.txt"), "dos\n");
    expect(workspaceFingerprint(dir, runCommand)).not.toBe(before!);
    expect(workspaceFingerprint(mkdtempSync(join(tmpdir(), "potion-nogit-")), runCommand)).toBeUndefined();
  });

  test("solo vale un verde del estado actual", () => {
    const base = { id: "c", projectDir: "/p", title: "t", body: "", status: "in_progress", assignees: [], evidence: [], verdicts: [], comments: [], createdAt: 1, updatedAt: 1 } as Card;
    const run = (status: "passed" | "failed", fingerprint?: string) => ({ ...base, gateRun: { status, steps: [], fingerprint, startedAt: 1 } });
    expect(gatesPassed(base, "f1")).toMatchObject({ ok: false, code: "needs_gates" });
    expect(gatesPassed(run("failed", "f1"), "f1")).toMatchObject({ ok: false, code: "needs_gates" });
    expect(gatesPassed(run("passed", "f0"), "f1")).toMatchObject({ ok: false, code: "needs_gates" });
    expect(gatesPassed(run("passed", "f1"), undefined)).toMatchObject({ ok: false, code: "needs_gates" });
    expect(gatesPassed(run("passed", "f1"), "f1").ok).toBe(true);
  });
});

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

describe("→ review pasa por los gates (por WebSocket)", () => {
  test("rojo: se queda en curso con el motivo; verde: entra en review; si el código cambia, hay que repetir", async () => {
    let unit: SpawnResult = { exitCode: 1, output: "FAIL login.test.ts" };
    const spawn = scripted({});
    const gateSpawn: Spawn = (cmd, cwd, t) => (cmd.at(-1)!.endsWith("unit") ? Promise.resolve(unit) : spawn(cmd, cwd, t));
    current = await startTestHub({ gateSpawn });
    const { client } = current;
    const projectDir = gitRepo();
    harnessFile.save(projectDir, harness("build", "unit"));

    const c = (await client.request("card.create", { projectDir, title: "Login" })) as Card;
    for (const to of ["ready", "in_progress"] as const) await client.request("card.move", { cardId: c.id, to });

    const asked = (await client.request("card.move", { cardId: c.id, to: "review" })) as Card;
    expect(asked.status).toBe("in_progress");
    expect(asked.gateRun?.status).toBe("running");
    const red = await client.waitFor("board.changed", (x) => x.id === c.id && x.gateRun?.status === "failed" && x.comments.length > 0);
    expect(red.status).toBe("in_progress");
    expect(red.gateRun!.steps.map((s) => s.status)).toEqual(["passed", "failed"]);
    expect(red.gateRun!.steps[1]!.output).toContain("FAIL login.test.ts");
    expect(red.comments.at(-1)!.text).toContain('Gate "unit" failed');

    unit = { exitCode: 0, output: "" };
    await client.request("card.move", { cardId: c.id, to: "review" });
    const green = await client.waitFor("board.changed", (x) => x.id === c.id && x.status === "review");
    expect(green.gateRun).toMatchObject({ status: "passed" });

    // De vuelta a curso y con el código cambiado: el verde de antes ya no vale.
    await client.request("card.move", { cardId: c.id, to: "in_progress" });
    writeFileSync(join(projectDir, "a.txt"), "cambio\n");
    const again = (await client.request("card.move", { cardId: c.id, to: "review" })) as Card;
    expect(again.status).toBe("in_progress");
    expect(again.gateRun?.status).toBe("running");
    await client.waitFor("board.changed", (x) => x.id === c.id && x.status === "review");
  });

  test("el salto tiene que ser válido aunque haya gates; sin harness, como siempre", async () => {
    current = await startTestHub({ gateSpawn: scripted({}) });
    const { client } = current;
    const withHarness = gitRepo();
    harnessFile.save(withHarness, harness("build"));
    const c = (await client.request("card.create", { projectDir: withHarness, title: "x" })) as Card;
    expect(await rejectionOf(client.request("card.move", { cardId: c.id, to: "review" }))).toMatchObject({ code: "transition" });

    const plain = (await client.request("card.create", { projectDir: current.projectDir, title: "y" })) as Card;
    for (const to of ["ready", "in_progress"] as const) await client.request("card.move", { cardId: plain.id, to });
    expect(((await client.request("card.move", { cardId: plain.id, to: "review" })) as Card).status).toBe("review");
  });

  test("harness.run prueba uno propuesto sin guardarlo; harness.save valida", async () => {
    current = await startTestHub({ gateSpawn: scripted({ lint: { exitCode: 2, output: "no-unused-vars" } }) });
    const { client, projectDir } = current;
    const r = (await client.request("harness.run", { projectDir, harness: harness("build", "lint") })) as HarnessRunResult;
    expect(r.passed).toBe(false);
    expect(r.steps[1]!.output).toContain("no-unused-vars");
    expect(harnessFile.load(projectDir)).toBeNull();
    expect(await rejectionOf(client.request("harness.run", { projectDir }))).toMatchObject({ code: "not_found" });
    expect(await rejectionOf(client.request("harness.save", { projectDir, harness: { gates: [] } }))).toMatchObject({ code: "invalid_payload" });
    await client.request("harness.save", { projectDir, harness: harness("build") });
    expect(harnessFile.load(projectDir)!.gates[0]!.name).toBe("build");
  });
});
