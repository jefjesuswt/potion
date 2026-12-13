import { describe, expect, test } from "bun:test";
import { exitStopReason, isKilledExit } from "../src/sessions/stop-reason.ts";

describe("motivo de una parada espontánea", () => {
  test("137 y OOM se etiquetan como kill", () => {
    expect(isKilledExit("claude exited with code 137")).toBe(true);
    expect(isKilledExit("SIGKILL")).toBe(true);
    expect(isKilledExit("boom")).toBe(false);
    expect(exitStopReason("claude exited with code 137", undefined, 60)).toMatch(/^killed /);
  });

  test("maxTurns sin valor no se anuncia como «max turns reached (0)»", () => {
    expect(exitStopReason(undefined, { outcome: "error", numTurns: 5 }, 0)).toBe("turn failed");
    expect(exitStopReason(undefined, { outcome: "error", numTurns: 60 }, 60)).toBe("max turns reached (60)");
  });
});
