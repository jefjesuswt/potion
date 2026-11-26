import type { Cdp } from "./cdp-client.ts";

/** Teclas sin texto propio: código DOM y keyCode de Windows que espera CDP. */
const SPECIAL: Record<string, { code: string; keyCode: number; text?: string }> = {
  Enter: { code: "Enter", keyCode: 13, text: "\r" },
  Backspace: { code: "Backspace", keyCode: 8 },
  Tab: { code: "Tab", keyCode: 9 },
  Escape: { code: "Escape", keyCode: 27 },
  Delete: { code: "Delete", keyCode: 46 },
  ArrowLeft: { code: "ArrowLeft", keyCode: 37 },
  ArrowUp: { code: "ArrowUp", keyCode: 38 },
  ArrowRight: { code: "ArrowRight", keyCode: 39 },
  ArrowDown: { code: "ArrowDown", keyCode: 40 },
  Home: { code: "Home", keyCode: 36 },
  End: { code: "End", keyCode: 35 },
  PageUp: { code: "PageUp", keyCode: 33 },
  PageDown: { code: "PageDown", keyCode: 34 },
};

/** Un carácter imprimible: su keyCode de Windows (letras y cifras en mayúscula, el resto 0). */
function charKeyCode(key: string): number {
  const up = key.toUpperCase();
  return /^[A-Z0-9]$/.test(up) ? up.charCodeAt(0) : 0;
}

/**
 * Pulsa y suelta una tecla en la pestaña. Con Ctrl/Alt/Meta no se manda texto, para que los atajos
 * (Ctrl+A, Ctrl+C) lleguen como atajos y no escriban una letra.
 */
export async function pressKey(cdp: Cdp, sessionId: string, key: string, text: string | undefined, modifiers: number): Promise<void> {
  const special = SPECIAL[key];
  const shortcut = (modifiers & 0b0111) !== 0;
  const typed = shortcut ? undefined : (special?.text ?? text);
  const base = {
    key,
    code: special?.code ?? (key.length === 1 && /[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : ""),
    windowsVirtualKeyCode: special?.keyCode ?? charKeyCode(key),
    modifiers,
  };
  await cdp.send("Input.dispatchKeyEvent", { ...base, type: typed ? "keyDown" : "rawKeyDown", ...(typed ? { text: typed, unmodifiedText: typed } : {}) }, sessionId);
  await cdp.send("Input.dispatchKeyEvent", { ...base, type: "keyUp" }, sessionId);
}
