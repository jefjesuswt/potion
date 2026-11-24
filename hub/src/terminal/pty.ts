import { homedir } from "node:os";

/** Una shell con pseudo-terminal: lo que TerminalService necesita de ella. */
export interface Pty {
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(): void;
}

export type PtyOptions = { cols: number; rows: number; onData(text: string): void; onExit(exitCode: number | null): void };

/** Arranca la shell del usuario. Los tests pasan una falsa. */
export type PtySpawn = (opts: PtyOptions) => { shell: string; pty: Pty };

/** La shell del usuario: `$SHELL` como shell de login en Linux/macOS; pwsh (o Windows PowerShell) en Windows. */
export function userShell(platform = process.platform, env = process.env, which = Bun.which): string[] {
  if (platform === "win32") return [which("pwsh") ?? "powershell.exe", "-NoLogo"];
  return [env.SHELL || "/bin/sh", "-l"];
}

/** PTY nativo de Bun (`Bun.spawn({ terminal })`): openpty en Linux/macOS, ConPTY en Windows. */
export const bunPty: PtySpawn = ({ cols, rows, onData, onExit }) => {
  const cmd = userShell();
  // stream: true guarda los bytes de un carácter UTF-8 partido entre dos lecturas.
  const decoder = new TextDecoder();
  const proc = Bun.spawn(cmd, {
    cwd: homedir(),
    env: { ...process.env, TERM: "xterm-256color", COLORTERM: "truecolor" },
    terminal: { cols, rows, data: (_t, bytes) => onData(decoder.decode(bytes, { stream: true })) },
  });
  proc.exited.then((code) => onExit(code), () => onExit(null));
  const term = proc.terminal!;
  return {
    shell: cmd[0]!,
    pty: {
      write: (d) => void term.write(d),
      resize: (c, r) => term.resize(c, r),
      kill: () => {
        proc.kill();
        term.close();
      },
    },
  };
};
