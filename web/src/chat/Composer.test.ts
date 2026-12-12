// Micrófono del compositor: la web no dicta (el dictado real es Fase 4), así
// que siempre es stub con aviso, haya o no capacidad `voice` en el hub.
import { describe, expect, test } from "bun:test";
import { voiceMicMode, VOICE_UNAVAILABLE } from "./Composer.tsx";

describe("voice stub", () => {
  test("always stub, even with voice capability", () => {
    expect(voiceMicMode(["voice", "attachments"])).toBe("stub");
    expect(voiceMicMode(["attachments"])).toBe("stub");
    expect(voiceMicMode([])).toBe("stub");
  });

  test("the notice says dictation is unavailable on this device", () => {
    expect(VOICE_UNAVAILABLE).toBe("Voice input isn't available on this device");
  });
});
