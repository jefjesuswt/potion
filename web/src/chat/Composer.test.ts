// Micrófono y envío del compositor: sin puente avisa; con puente dicta y el
// texto viaja como `source: "voice"`. Los adjuntos del puente llevan metadatos.
import { describe, expect, test } from "bun:test";
import { composerSend, voiceBridgeMode, voiceErrorNotice, VOICE_UNAVAILABLE } from "./Composer.tsx";

describe("voice bridge", () => {
  test("stub without a dictation bridge, even with voice capability", () => {
    expect(voiceBridgeMode([])).toBe("stub");
    expect(voiceBridgeMode(["notify", "pick_files"])).toBe("stub");
  });

  test("the Android/Tauri bridge dictates when it announces the capability", () => {
    expect(voiceBridgeMode(["dictate", "notify", "pick_files"])).toBe("bridge");
  });

  test("dictated text is sent with source voice", () => {
    const out = composerSend("  revisa el mapa  ", [], true);
    expect(out).toEqual({ text: "revisa el mapa", source: "voice", attachments: [] });
    expect(composerSend("typed", [], false).source).toBe("typed");
  });

  test("attachments travel as their ids", () => {
    const out = composerSend("mira", [{ id: "a-1", name: "notas.md", size: 4, kind: "text" }], false);
    expect(out.attachments).toEqual(["a-1"]);
  });

  test("state 11: denied microphone shows a human message and settings access", () => {
    const n = voiceErrorNotice("voice_permission_denied");
    expect(n).toEqual({ testid: "voice_permission_denied", text: "Microphone permission is needed", settings: true });
  });

  test("the notice says dictation is unavailable on this device", () => {
    expect(VOICE_UNAVAILABLE).toBe("Voice input isn't available on this device");
    expect(voiceErrorNotice("voice_unavailable").settings).toBe(false);
  });
});
