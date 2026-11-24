import type { HubBus } from "../hub-events.ts";
import type { BackgroundTask, TaskOutput } from "../protocol/index.ts";
import type { TaskReport } from "../runtime/agent-runtime.ts";
import { DomainError } from "../shared/domain-error.ts";

/** ponytail: en memoria y con tope; al reiniciar el hub se pierden (los procesos que las corrían también). */
const MAX_TASKS = 100;

type Entry = { task: BackgroundTask; read?: () => Promise<TaskOutput>; stop?: () => Promise<void> };

/**
 * Comandos que los agentes dejaron corriendo en segundo plano, para la lista del sidebar.
 * Los informa el runtime (RuntimeCallbacks.onTask); cada cambio sale a la app como `task.changed`.
 */
export class BackgroundTasks {
  private readonly tasks = new Map<string, Entry>();

  constructor(
    private readonly bus: HubBus,
    private readonly now: () => number = Date.now,
  ) {}

  list(): BackgroundTask[] {
    return [...this.tasks.values()].map((e) => e.task).sort((a, b) => b.startedAt - a.startedAt);
  }

  report(sessionId: string, r: TaskReport, read?: () => Promise<TaskOutput>, stop?: () => Promise<void>): void {
    const k = key(sessionId, r.taskId);
    const prev = this.tasks.get(k);
    if (!prev && r.status !== "running") return; // una tarea que no vimos empezar (p. ej. en primer plano)
    const status = r.status ?? prev!.task.status;
    const task: BackgroundTask = {
      sessionId,
      taskId: r.taskId,
      description: r.description ?? prev?.task.description ?? "",
      status,
      startedAt: prev?.task.startedAt ?? this.now(),
      endedAt: status === "running" ? null : (prev?.task.endedAt ?? this.now()),
    };
    this.tasks.set(k, { task, read: read ?? prev?.read, stop: status === "running" ? (stop ?? prev?.stop) : undefined });
    this.prune();
    this.bus.emit("task.changed", task);
  }

  /** Detiene una tarea en curso (idempotente si ya acabó). */
  async stop(sessionId: string, taskId: string): Promise<BackgroundTask> {
    const entry = this.tasks.get(key(sessionId, taskId));
    if (!entry) throw new DomainError("not_found", "Task not found.");
    if (entry.task.status !== "running") return entry.task;
    if (!entry.stop) throw new DomainError("invalid", "This task can't be stopped.");
    await entry.stop();
    this.report(sessionId, { taskId, status: "stopped" });
    return this.tasks.get(key(sessionId, taskId))!.task;
  }

  /** El proceso de la sesión terminó: sus tareas vivas mueren con él y ya no se puede leer su salida. */
  sessionEnded(sessionId: string): void {
    for (const e of [...this.tasks.values()]) {
      if (e.task.sessionId !== sessionId) continue;
      e.read = undefined;
      e.stop = undefined;
      if (e.task.status === "running") this.report(sessionId, { taskId: e.task.taskId, status: "stopped" });
    }
  }

  /** null si la sesión ya no está viva. */
  async output(sessionId: string, taskId: string): Promise<TaskOutput | null> {
    const read = this.tasks.get(key(sessionId, taskId))?.read;
    return read ? read() : null;
  }

  private prune(): void {
    const ended = this.list().filter((t) => t.status !== "running").reverse();
    while (this.tasks.size > MAX_TASKS && ended.length) {
      const t = ended.shift()!;
      this.tasks.delete(key(t.sessionId, t.taskId));
    }
  }
}

const key = (sessionId: string, taskId: string) => `${sessionId}:${taskId}`;
