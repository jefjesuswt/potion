// Tool calls agrupadas: el use lleva nombre+resumen y el result de la misma
// llamada se pliega dentro (nada de JSON crudo, nada de filas vacías).
import { describe, expect, test } from "bun:test";
import { eventsToItems, groupNotices, toolInputLines, type FeedItem } from "./Feed.tsx";
import type { SessionEventPayload } from "./chatTypes.ts";

function stored(seq: number, event: SessionEventPayload["event"]): SessionEventPayload {
  return { seq, sessionId: "s-1", ts: 1_000 + seq, event };
}

describe("tool calls agrupadas", () => {
  test("use + result con el mismo id salen en una sola fila con nombre, resumen y salida", () => {
    const items = eventsToItems([
      stored(1, { kind: "tool_use", toolUseId: "t1", name: "bash", summary: "lista la carpeta", input: { cmd: "ls" } }),
      stored(2, { kind: "tool_result", toolUseId: "t1", isError: false, summary: "salida", output: "a.txt\n" }),
    ]);
    expect(items.length).toBe(1);
    expect(items[0].kind).toBe("tool");
    expect(items[0].text).toContain("bash");
    expect(items[0].text).toContain("lista la carpeta");
    expect(items[0].tool?.output).toBe("a.txt\n");
    expect(items[0].tool?.isError).toBe(false);
  });

  test("result huérfano y use sin result salen cada uno con su resumen", () => {
    const items = eventsToItems([
      stored(1, { kind: "tool_result", toolUseId: "t9", isError: true, summary: "falló", output: "boom" }),
      stored(2, { kind: "tool_use", toolUseId: "t2", name: "read", summary: "lee f", input: { path: "f" } }),
    ]);
    expect(items.length).toBe(2);
    expect(items[0].text).toContain("falló");
    expect(items[1].text).toContain("read");
  });

  test("el nombre nunca sale vacío aunque falte el resumen", () => {
    const items = eventsToItems([stored(1, { kind: "tool_use", toolUseId: "t3", name: "bash" })]);
    expect(items.length).toBe(1);
    expect(items[0].text).toBe("bash");
  });

  test("el input sale como líneas clave: valor, sin JSON crudo", () => {
    expect(toolInputLines({ cmd: "ls", flags: ["-a"] })).toEqual(["cmd: ls", `flags: ${JSON.stringify(["-a"])}`]);
    expect(toolInputLines("ya es texto")).toEqual(["ya es texto"]);
  });

  test("en paralelo el resultado encuentra su use aunque haya otra llamada en medio", () => {
    const items = eventsToItems([
      stored(1, { kind: "tool_use", toolUseId: "t1", name: "bash", summary: "primera", input: { cmd: "a" } }),
      stored(2, { kind: "tool_use", toolUseId: "t2", name: "read", summary: "segunda", input: { path: "b" } }),
      stored(3, { kind: "tool_result", toolUseId: "t1", isError: false, summary: "salida", output: "salida P1\n" }),
    ]);
    expect(items.length).toBe(2);
    expect(items[0].tool?.output).toBe("salida P1\n");
    expect(items[0].text).toContain("bash");
    expect(items[1].tool?.output).toBeUndefined();
    expect(items[1].text).toContain("read");
  });
});

describe("avisos seguidos del mismo hilo", () => {
  const notice = (key: string, sid: string): FeedItem => ({
    key,
    kind: "text",
    text: `aviso ${key}`,
    from: { kind: "agent", sessionId: sid, personaId: "gum" },
    ts: 1,
  });

  test("dos avisos seguidos del mismo hilo salen como un solo grupo", () => {
    const rows = groupNotices([notice("a1", "s-1"), notice("a2", "s-1")]);
    expect(rows.length).toBe(1);
    expect("group" in rows[0]!).toBe(true);
  });

  test("un aviso solo no se agrupa", () => {
    const rows = groupNotices([notice("a1", "s-1")]);
    expect(rows.length).toBe(1);
    expect("group" in rows[0]!).toBe(false);
  });

  test("hilos distintos salen en grupos separados", () => {
    const rows = groupNotices([notice("a1", "s-1"), notice("a2", "s-2")]);
    expect(rows.length).toBe(2);
    expect(rows.every((r) => !("group" in r))).toBe(true);
  });
});
