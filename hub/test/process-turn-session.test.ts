import { describe, expect, test } from "bun:test";
import type { SessionEvent } from "../src/protocol/index.ts";
import type { RuntimeCallbacks } from "../src/runtime/agent-runtime.ts";
import { createTurnSession, exitMessage, type TurnMapped, type TurnMapper, type TurnProcess } from "../src/runtime/process-turn-session.ts";
import { parseJsonLine } from "../src/shared/read-lines.ts";

type Line = { id?: string; text?: string };

class FakeMapper implements TurnMapper<Line> {
  finished = false;
  map(line: Line): TurnMapped[] {
    if (line.id) return [{ type: "runtime_session_id", id: line.id }];
    return [{ type: "event", event: { kind: "runtime_error", message: line.text ?? "" } as SessionEvent }];
  }
  turnEnd(outcome: "success" | "error" | "interrupted"): TurnMapped {
    this.finished = true;
    return { type: "event", event: { kind: "runtime_error", message: `end:${outcome}` } as SessionEvent };
  }
}

function proc(lines: string[], code: number, stderr = ""): TurnProcess {
  return {
    lines: (async function* () {
      yield* lines;
    })(),
    exited: Promise.resolve(code),
    stderr: Promise.resolve(stderr),
    kill() {},
  };
}

function callbacks() {
  const events: string[] = [];
  const ids: string[] = [];
  const cb = {
    onEvent: (e: SessionEvent) => events.push((e as { message: string }).message),
    onRuntimeSessionId: (id: string) => ids.push(id),
  } as unknown as RuntimeCallbacks;
  return { cb, events, ids };
}

const tick = () => new Promise((r) => setTimeout(r, 5));

describe("createTurnSession", () => {
  test("mapea las líneas JSON, ignora el ruido e informa el id de sesión", async () => {
    const { cb, events, ids } = callbacks();
    const seen: string[] = [];
    const s = createTurnSession<Line>(
      {
        label: "cli",
        startTurn: () => ({ proc: proc(['{"id":"abc"}', "warning: noise", '{"text":"hola"}'], 0), mapper: new FakeMapper() }),
        onRuntimeSessionId: (id) => seen.push(id),
        configure: () => {},
      },
      cb,
    );
    s.send("hi", "queue");
    await tick();
    expect(ids).toEqual(["abc"]);
    expect(seen).toEqual(["abc"]);
    expect(events).toEqual(["hola", "end:success"]);
  });

  test("si la CLI sale con error sin cerrar el turno, da el código y el final del stderr", async () => {
    const { cb, events } = callbacks();
    const s = createTurnSession<Line>(
      { label: "agy", startTurn: () => ({ proc: proc([], 2, "a\nb\nc\nd\n"), mapper: new FakeMapper() }), onRuntimeSessionId: () => {}, configure: () => {} },
      cb,
    );
    s.send("hi", "queue");
    await tick();
    expect(events).toEqual(["agy exited with code 2: b c d", "end:error"]);
  });

  test("los mensajes durante un turno esperan al siguiente", async () => {
    const { cb } = callbacks();
    const texts: string[] = [];
    let release!: (code: number) => void;
    const s = createTurnSession<Line>(
      {
        label: "cli",
        startTurn: (text) => {
          texts.push(text);
          const exited = texts.length === 1 ? new Promise<number>((r) => (release = r)) : Promise.resolve(0);
          return { proc: { ...proc([], 0), exited }, mapper: new FakeMapper() };
        },
        onRuntimeSessionId: () => {},
        configure: () => {},
      },
      cb,
    );
    s.send("uno", "queue");
    s.send("dos", "queue");
    await tick();
    expect(texts).toEqual(["uno"]);
    release(0);
    await tick();
    expect(texts).toEqual(["uno", "dos"]);
  });

  test("interrumpir con un mensaje en espera lo entrega en el turno siguiente («Send now» de la web)", async () => {
    const { cb, events } = callbacks();
    const texts: string[] = [];
    let release!: (code: number) => void;
    const s = createTurnSession<Line>(
      {
        label: "cli",
        startTurn: (text) => {
          texts.push(text);
          const exited = texts.length === 1 ? new Promise<number>((r) => (release = r)) : Promise.resolve(0);
          return { proc: { ...proc([], 0), exited, kill: () => release(137) }, mapper: new FakeMapper() };
        },
        onRuntimeSessionId: () => {},
        configure: () => {},
      },
      cb,
    );
    s.send("uno", "steer");
    s.send("dos", "steer");
    await tick();
    await s.interrupt();
    await tick();
    expect(texts).toEqual(["uno", "dos"]);
    expect(events).toEqual(["end:interrupted", "end:success"]);
  });

  test("exitMessage sin stderr no añade dos puntos", () => {
    expect(exitMessage("opencode", 1, "  ")).toBe("opencode exited with code 1");
  });

  test("parseJsonLine solo acepta objetos JSON", () => {
    expect(parseJsonLine<{ a: number }>(' {"a":1} ')).toEqual({ a: 1 });
    expect(parseJsonLine("[1]")).toBeNull();
    expect(parseJsonLine("{roto")).toBeNull();
  });
});
