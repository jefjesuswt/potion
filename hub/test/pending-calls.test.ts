import { describe, expect, test } from "bun:test";
import { PendingCalls } from "../src/nodes/pending-calls.ts";

describe("PendingCalls", () => {
  test("da ids distintos y resuelve con la respuesta de su dueño", async () => {
    const calls = new PendingCalls();
    const a = calls.open("n1", 1_000, () => new Error("timeout"));
    const b = calls.open("n1", 1_000, () => new Error("timeout"));
    expect(a.id).not.toBe(b.id);
    expect(calls.resolve(a.id, "ok", "n1")).toBe(true);
    expect(await a.result).toBe("ok");
    expect(calls.resolve(b.id, "x", "n1")).toBe(true);
    expect(calls.size).toBe(0);
  });

  test("ignora la respuesta de otro dueño o con un id desconocido", async () => {
    const calls = new PendingCalls();
    const a = calls.open("n1", 1_000, () => new Error("timeout"));
    expect(calls.resolve(a.id, "intruso", "n2")).toBe(false);
    expect(calls.resolve("nc-999", "x")).toBe(false);
    expect(calls.size).toBe(1);
    calls.reject(a.id, new Error("fin"));
    await expect(a.result).rejects.toThrow("fin");
  });

  test("vencido el plazo, falla con su error y sale de la tabla", async () => {
    const calls = new PendingCalls();
    const a = calls.open("n1", 10, () => new Error("node timed out"));
    await expect(a.result).rejects.toThrow("node timed out");
    expect(calls.size).toBe(0);
    expect(calls.resolve(a.id, "tarde", "n1")).toBe(false);
  });

  test("rejectAll falla solo las llamadas de ese dueño", async () => {
    const calls = new PendingCalls();
    const a = calls.open("n1", 1_000, () => new Error("timeout"));
    const b = calls.open("n2", 1_000, () => new Error("timeout"));
    calls.rejectAll("n1", new Error("offline"));
    await expect(a.result).rejects.toThrow("offline");
    expect(calls.size).toBe(1);
    calls.resolve(b.id, 1);
    expect(await b.result).toBe(1);
  });
});
