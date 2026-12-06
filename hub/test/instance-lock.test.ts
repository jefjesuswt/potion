import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { acquireInstanceLock, InstanceLockError } from "../src/store/instance-lock.ts";

const dbPath = () => join(mkdtempSync(join(tmpdir(), "potion-lock-")), "hub.sqlite");

/** Un pid que ya no existe (proceso corto que termina antes de mirarlo). */
async function deadPid(): Promise<number> {
  const proc = Bun.spawn([process.execPath, "-e", "0"], { stdout: "ignore", stderr: "ignore" });
  const pid = proc.pid;
  await proc.exited;
  return pid;
}

describe("candado de instancia", () => {
  test("dos hubs no pueden usar la misma base a la vez", () => {
    const path = dbPath();
    const first = acquireInstanceLock(path);
    expect(() => acquireInstanceLock(path)).toThrow(InstanceLockError);
    first.release();
    // Al soltarlo, otro (p. ej. tras un deploy) sí puede.
    const second = acquireInstanceLock(path);
    second.release();
  });

  test("un archivo de lock que dejó un proceso muerto no bloquea", async () => {
    const path = dbPath();
    writeFileSync(`${path}.lock`, JSON.stringify({ v: 2, pid: await deadPid(), start: "0" }));
    const lock = acquireInstanceLock(path);
    lock.release();
  });

  test("sin arranque legible, un pid muerto se reemplaza y uno vivo se respeta", async () => {
    const path = dbPath();
    // Fuera de Linux (o sin /proc) el lector de arranque devuelve undefined: manda solo el pid.
    const startOf = () => undefined;

    writeFileSync(`${path}.lock`, JSON.stringify({ v: 2, pid: await deadPid(), start: "x" }));
    const lock = acquireInstanceLock(path, { startOf });
    lock.release();

    writeFileSync(`${path}.lock`, JSON.stringify({ v: 2, pid: process.pid, start: "x" }));
    expect(() => acquireInstanceLock(path, { startOf })).toThrow(InstanceLockError);
  });

  test("un pid vivo con otro arranque u otro boot se reemplaza", () => {
    // Con el lector real: si isHeld devolviera true por el pid vivo, estos fallarían.
    const path = dbPath();
    writeFileSync(`${path}.lock`, JSON.stringify({ v: 2, pid: process.pid, start: "0" }));
    const first = acquireInstanceLock(path);
    first.release();

    writeFileSync(`${path}.lock`, JSON.stringify({ v: 2, pid: process.pid, boot: "otro-boot-que-no-existe" }));
    const second = acquireInstanceLock(path);
    second.release();
  });

  test("un .lock del formato anterior (solo pid) se ignora", () => {
    const path = dbPath();
    writeFileSync(`${path}.lock`, JSON.stringify({ pid: process.pid }));
    const lock = acquireInstanceLock(path);
    lock.release();
  });
});
