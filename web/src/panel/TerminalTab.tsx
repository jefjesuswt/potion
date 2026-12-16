// Pestaña Terminal (terminal-y-tareas.md): las tareas en segundo plano de la
// sesión y, debajo, la shell del equipo del hub.
import { useRef, useState, useSyncExternalStore, type ReactElement } from "react";
import { BackgroundTasks } from "../terminal/BackgroundTasks.tsx";
import { ShellTerminal } from "../terminal/ShellTerminal.tsx";
import { TaskOutput } from "../terminal/TaskOutput.tsx";
import { liveTask, type BackgroundTask } from "../terminal/tasks.ts";

const isTouch = (): boolean => window.matchMedia("(pointer: coarse)").matches;

export function TerminalTab({ tasks, wide }: { tasks: BackgroundTask[]; wide: boolean }): ReactElement {
  const [open, setOpen] = useState<string | null>(null);
  const touch = useSyncExternalStore(() => () => undefined, isTouch, () => false);
  const last = useRef<BackgroundTask | null>(null);
  const found = tasks.find((t) => t.taskId === open) ?? last.current;
  const task = open && found ? liveTask(tasks, found) : null;
  last.current = task;
  if (task) return <TaskOutput key={task.taskId} task={task} onBack={() => setOpen(null)} />;
  return (
    <>
      <BackgroundTasks tasks={tasks} now={Date.now()} onOpen={setOpen} />
      <ShellTerminal extraKeys={!wide || touch} />
    </>
  );
}
