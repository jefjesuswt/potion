// Micrófono del compositor: en vivo con capacidad, stub con aviso sin ella
// (contexto-del-agente.md estado 15; el dictado real es Fase 4).
import { describe, expect, test } from "bun:test";
import { voiceMicMode, VOICE_UNAVAILABLE_ES } from "./Composer.tsx";

describe("stub de voz", () => {
  test("en vivo con capacidad voice, stub sin ella", () => {
    expect(voiceMicMode(["voice", "attachments"])).toBe("live");
    expect(voiceMicMode(["attachments"])).toBe("stub");
    expect(voiceMicMode([])).toBe("stub");
  });

  test("el aviso dice que no hay dictado en el dispositivo", () => {
    expect(VOICE_UNAVAILABLE_ES).toBe("Dictado no disponible en este dispositivo");
  });
});
