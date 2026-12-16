// Salida de una tarea (TaskOutputDialog de Compose), refrescada cada segundo
// mientras corre. Se lee en la misma pestaña, como el plan, con botón atrás.
import { useEffect, useState, type ReactElement } from "react";
import "./terminal.css";
import { hubRequest } from "../client/hub-request.ts";
import { Button } from "../kit/Button.tsx";
import { Chip } from "../kit/Chip.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { useConnection } from "../state/connection.ts";
import { ReadOnlyTerminal } from "./ReadOnlyTerminal.tsx";
import { isRunning, TASK_STATUS, type BackgroundTask } from "./tasks.ts";

const POLL_MS = 1_000;

type Output = { output: string; truncated: boolean };

export function TaskOutput({ task, onBack }: { task: BackgroundTask; onBack: () => void }): ReactElement {
  const { sessionId, taskId } = task;
  const running = isRunning(task);
  const connected = useConnection((s) => s.kind === "connected");
  const [output, setOutput] = useState<Output | null>(null);
  const [problem, setProblem] = useState<"gone" | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [stopping, setStopping] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);

  useEffect(() => {
    // Sin conexión las peticiones se quedan en cola: se lee al volver.
    if (!connected) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () =>
      void hubRequest<Output | null>("task.output", { sessionId, taskId }).then(
        (o) => {
          if (!alive) return;
          // null: la sesión terminó y ya no se puede leer; lo último leído se queda, con su aviso.
          setProblem(o ? null : "gone");
          if (o) setOutput(o);
          if (o && running) timer = setTimeout(read, POLL_MS);
        },
        () => {
          if (!alive) return;
          setProblem("failed");
          if (running) timer = setTimeout(read, POLL_MS);
        },
      );
    read();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [connected, sessionId, taskId, running, attempt]);

  const stop = () => {
    setStopping(true);
    setStopError(null);
    void hubRequest("task.stop", { sessionId, taskId })
      .catch((e: unknown) => setStopError(e instanceof Error ? e.message : "Couldn't stop the task."))
      .finally(() => setStopping(false));
  };

  const status = TASK_STATUS[task.status];
  const notice = !connected
    ? "Can't reach the hub. The output will update when it's back."
    : problem === "gone"
      ? "The session that ran it has ended. This is the last output read."
      : problem === "failed"
        ? "Couldn't refresh the output."
        : null;
  return (
    <div className="task-output" data-testid="task_output">
      <div className="task-output__head">
        <IconButton label="Back to Terminal" testid="task_back" size={32} onClick={onBack}>
          <Icon name="back" size={18} />
        </IconButton>
        <span className="task-output__title" title={task.description}>{task.description}</span>
        <Chip text={status.label} tone={status.tone} size="small" testid="task_status" />
        {running && <Button variant="secondary" testid="stop_task_btn" disabled={stopping || !connected} onClick={stop}>Stop</Button>}
      </div>
      {stopError && <p className="task-output__error" role="alert">{stopError}</p>}
      {output ? (
        <>
          {notice && <p className="task-output__note" role="status" data-testid="task_notice">{notice}</p>}
          {output.truncated && <p className="task-output__note">Showing the last 8 KB.</p>}
          {output.output ? <ReadOnlyTerminal text={output.output} label={`Output of ${task.description}`} /> : <EmptyHint text={running ? "No output yet." : "No output."} />}
        </>
      ) : !connected ? (
        <EmptyHint text="Can't reach the hub. The output will load when it's back." />
      ) : problem === "gone" ? (
        <EmptyHint text="The session that ran it has ended, so its output can't be read anymore." />
      ) : problem === "failed" ? (
        <div className="panel-error">
          <EmptyHint text="Couldn't load the output." />
          <Button variant="secondary" testid="task_retry" onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
        </div>
      ) : (
        <EmptyHint text="Loading…" />
      )}
    </div>
  );
}
