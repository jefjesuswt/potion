// Pestaña Terminal (terminal-y-tareas.md): los comandos en segundo plano de la
// sesión y, debajo, la shell del equipo del hub.
import { useRef, useState, useSyncExternalStore, type ReactElement } from "react";
import { BackgroundCommands } from "../terminal/BackgroundCommands.tsx";
import { ShellTerminal } from "../terminal/ShellTerminal.tsx";
import { CommandOutput } from "../terminal/CommandOutput.tsx";
import { liveCommand, type BackgroundCommand } from "../terminal/commands.ts";

const isTouch = (): boolean => window.matchMedia("(pointer: coarse)").matches;

export function TerminalTab({ commands, wide }: { commands: BackgroundCommand[]; wide: boolean }): ReactElement {
  const [open, setOpen] = useState<string | null>(null);
  const touch = useSyncExternalStore(() => () => undefined, isTouch, () => false);
  const last = useRef<BackgroundCommand | null>(null);
  const found = commands.find((c) => c.commandId === open) ?? last.current;
  const command = open && found ? liveCommand(commands, found) : null;
  last.current = command;
  if (command) return <CommandOutput key={command.commandId} command={command} onBack={() => setOpen(null)} />;
  return (
    <>
      <BackgroundCommands commands={commands} now={Date.now()} onOpen={setOpen} />
      <ShellTerminal extraKeys={!wide || touch} />
    </>
  );
}
