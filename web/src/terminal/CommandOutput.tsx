// Salida de un comando (TaskOutputDialog de Compose congelado), refrescada cada segundo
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
import { isRunning, COMMAND_STATUS, type BackgroundCommand } from "./commands.ts";

const POLL_MS = 1_000;

type Output = { output: string; truncated: boolean };

export function CommandOutput({ command, onBack }: { command: BackgroundCommand; onBack: () => void }): ReactElement {
  const { sessionId, commandId } = command;
  const running = isRunning(command);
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
      void hubRequest<Output | null>("command.output", { sessionId, commandId }).then(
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
  }, [connected, sessionId, commandId, running, attempt]);

  const stop = () => {
    setStopping(true);
    setStopError(null);
    void hubRequest("command.stop", { sessionId, commandId })
      .catch((e: unknown) => setStopError(e instanceof Error ? e.message : "Couldn't stop the command."))
      .finally(() => setStopping(false));
  };

  const status = COMMAND_STATUS[command.status];
  const notice = !connected
    ? "Can't reach the hub. The output will update when it's back."
    : problem === "gone"
      ? "The session that ran it has ended. This is the last output read."
      : problem === "failed"
        ? "Couldn't refresh the output."
        : null;
  return (
    <div className="command-output" data-testid="command_output">
      <div className="command-output__head">
        <IconButton label="Back to Terminal" testid="command_back" size={32} onClick={onBack}>
          <Icon name="back" size={18} />
        </IconButton>
        <span className="command-output__title" title={command.description}>{command.description}</span>
        <Chip text={status.label} tone={status.tone} size="small" testid="command_status" />
        {running && <Button variant="secondary" testid="stop_command_btn" disabled={stopping || !connected} onClick={stop}>Stop</Button>}
      </div>
      {stopError && <p className="command-output__error" role="alert">{stopError}</p>}
      {output ? (
        <>
          {notice && <p className="command-output__note" role="status" data-testid="command_notice">{notice}</p>}
          {output.truncated && <p className="command-output__note">Showing the last 8 KB.</p>}
          {output.output ? <ReadOnlyTerminal text={output.output} label={`Output of ${command.description}`} /> : <EmptyHint text={running ? "No output yet." : "No output."} />}
        </>
      ) : !connected ? (
        <EmptyHint text="Can't reach the hub. The output will load when it's back." />
      ) : problem === "gone" ? (
        <EmptyHint text="The session that ran it has ended, so its output can't be read anymore." />
      ) : problem === "failed" ? (
        <div className="panel-error">
          <EmptyHint text="Couldn't load the output." />
          <Button variant="secondary" testid="command_retry" onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
        </div>
      ) : (
        <EmptyHint text="Loading…" />
      )}
    </div>
  );
}
