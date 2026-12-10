// Micrófono del compositor: la web no dicta (el dictado real es Fase 4), así
// que siempre es stub con aviso, haya o no capacidad `voice` en el hub.
import { describe, expect, test } from "bun:test";
import { voiceMicMode, VOICE_UNAVAILABLE_ES } from "./Composer.tsx";

describe("stub de voz", () => {
  test("siempre stub, incluso con capacidad voice", () => {
    expect(voiceMicMode(["voice", "attachments"])).toBe("stub");
    expect(voiceMicMode(["attachments"])).toBe("stub");
    expect(voiceMicMode([])).toBe("stub");
  });

  test("el aviso dice que no hay dictado en el dispositivo", () => {
    expect(VOICE_UNAVAILABLE_ES).toBe("Dictado no disponible en este dispositivo");
  });
});
