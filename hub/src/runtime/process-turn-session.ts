import type { SessionEvent, SessionSettings } from "../protocol/index.ts";
import { parseJsonLine } from "../shared/read-lines.ts";
import type { LineProcess } from "../shared/run-command.ts";
import type { AgentSession, RuntimeCallbacks } from "./agent-runtime.ts";

/** El proceso de un turno: sus líneas de salida (NDJSON), su código de salida, su stderr y cómo matarlo. */
export type TurnProcess = LineProcess;

export type TurnMapped = { type: "event"; event: SessionEvent } | { type: "runtime_session_id"; id: string };

/** Traduce las líneas de un turno a eventos. `turnEnd` cierra el turno si la CLI no lo cerró. */
export interface TurnMapper<L> {
  readonly finished: boolean;
  map(line: L): TurnMapped[];
  turnEnd(outcome: "success" | "error" | "interrupted"): TurnMapped;
}

export type TurnSessionOptions<L> = {
  /** Nombre de la CLI en los errores ("agy exited with code 1: …"). */
  label: string;
  /** Lanza el proceso de un turno con el texto del usuario y da el mapper de ese turno. */
  startTurn(text: string): { proc: TurnProcess; mapper: TurnMapper<L> };
  /** La CLI informó su id de sesión: el runtime lo guarda para el turno siguiente. */
  onRuntimeSessionId(id: string): void;
  /** Ajustes nuevos: valen desde el turno siguiente. */
  configure(settings: SessionSettings): void;
};

/**
 * Sesión de un runtime que lanza un proceso por turno (agy, opencode). Sin steer: si llega un mensaje con
 * un turno en curso, espera al siguiente. Interrumpir o parar mata el proceso del turno.
 */
export function createTurnSession<L>(opts: TurnSessionOptions<L>, cb: RuntimeCallbacks): AgentSession {
  let current: { proc: TurnProcess; interrupted: boolean } | null = null;
  const pending: { text: string }[] = [];
  let stopped = false;

  const runTurn = async (text: string) => {
    const { proc, mapper } = opts.startTurn(text);
    const turn = { proc, interrupted: false };
    current = turn;
    try {
      for await (const raw of proc.lines) {
        const line = parseJsonLine<L>(raw);
        if (!line) continue;
        for (const item of mapper.map(line)) {
          if (item.type === "runtime_session_id") {
            opts.onRuntimeSessionId(item.id);
            cb.onRuntimeSessionId(item.id);
          } else cb.onEvent(item.event);
        }
      }
    } catch {
      // la lectura se corta al matar el proceso; el cierre se decide abajo
    }
    const code = await proc.exited;
    if (!mapper.finished) {
      if (!turn.interrupted && code !== 0) cb.onEvent({ kind: "runtime_error", message: exitMessage(opts.label, code, await proc.stderr) });
      const end = mapper.turnEnd(turn.interrupted ? "interrupted" : code === 0 ? "success" : "error");
      if (end.type === "event") cb.onEvent(end.event);
    }
    current = null;
    const next = pending.shift();
    if (next !== undefined && !stopped) void runTurn(next.text);
  };

  return {
    send(text, _mode, attachments) {
      const full = attachments?.length ? `${text}\n${attachments.map((a) => `[adjunto: ${a.path}]`).join("\n")}` : text;
      if (stopped) return;
      if (current) pending.push({ text: full });
      else void runTurn(full);
    },
    async interrupt() {
      if (!current) return;
      current.interrupted = true;
      current.proc.kill();
      await current.proc.exited;
    },
    async configure(next) {
      opts.configure(next);
    },
    stop() {
      stopped = true;
      pending.length = 0;
      if (current) {
        current.interrupted = true;
        current.proc.kill();
      }
    },
  };
}

/** "agy exited with code 1: <últimas 3 líneas de stderr>". */
export function exitMessage(label: string, code: number, stderr: string): string {
  const err = stderr.trim().split("\n").slice(-3).join(" ");
  return `${label} exited with code ${code}${err ? `: ${err}` : ""}`;
}
