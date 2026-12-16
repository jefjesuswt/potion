// Teclas de la barra extra del móvil (TerminalKeys.kt): las que el teclado del
// sistema no tiene, y lo que manda cada una a la shell.
export type ExtraKey = "Esc" | "Tab" | "Ctrl" | "Up" | "Down" | "Left" | "Right" | "Pipe" | "Tilde";

export const EXTRA_KEYS: Array<{ key: ExtraKey; label: string; name: string }> = [
  { key: "Esc", label: "Esc", name: "Escape" },
  { key: "Tab", label: "Tab", name: "Tab" },
  { key: "Ctrl", label: "Ctrl", name: "Control" },
  { key: "Up", label: "↑", name: "Up" },
  { key: "Down", label: "↓", name: "Down" },
  { key: "Left", label: "←", name: "Left" },
  { key: "Right", label: "→", name: "Right" },
  { key: "Pipe", label: "|", name: "Pipe" },
  { key: "Tilde", label: "~", name: "Tilde" },
];

const ARROWS: Partial<Record<ExtraKey, string>> = { Up: "A", Down: "B", Right: "C", Left: "D" };

/** Ctrl+letra (y los símbolos de control clásicos) como byte de control; lo demás pasa igual. */
export function withCtrl(text: string): string {
  if (text.length !== 1) return text;
  if (/[a-z]/i.test(text)) return String.fromCharCode(text.toUpperCase().charCodeAt(0) - 64);
  switch (text) {
    case "@": case " ": return "\x00";
    case "[": return "\x1b";
    case "\\": return "\x1c";
    case "]": return "\x1d";
    case "^": return "\x1e";
    case "_": case "/": return "\x1f";
    default: return text;
  }
}

/** Lo que manda una tecla; null para Ctrl, que solo se queda pulsada para la siguiente.
 * `appCursor`: modo «application cursor keys», que piden vim, htop o less. */
export function keySequence(key: ExtraKey, appCursor: boolean, ctrl: boolean): string | null {
  const arrow = ARROWS[key];
  if (arrow) return ctrl ? `\x1b[1;5${arrow}` : `\x1b${appCursor ? "O" : "["}${arrow}`;
  switch (key) {
    case "Esc": return "\x1b";
    case "Tab": return "\t";
    case "Ctrl": return null;
    case "Pipe": return "|";
    default: return "~";
  }
}
