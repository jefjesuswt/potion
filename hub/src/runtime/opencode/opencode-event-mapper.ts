import type { SessionEvent } from "../../protocol/index.ts";
import { summarizeToolInput, truncate } from "../../shared/tool-summary.ts";

export type OpencodeMapped = { type: "event"; event: SessionEvent } | { type: "runtime_session_id"; id: string };

/**
 * Traduce los eventos de `opencode run --format json` (una línea JSON por evento) al protocolo de Potion.
 * Eventos: step_start, tool_use (con su resultado ya incluido), text y step_finish (reason "stop" = fin de turno).
 * Una instancia por turno: acumula tokens y coste de todos los pasos.
 */
export class OpencodeEventMapper {
  private sessionReported = false;
  private steps = 0;
  private cost = 0;
  private readonly usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
  finished = false;

  constructor(private readonly knownSessionId?: string) {
    this.sessionReported = Boolean(knownSessionId);
  }

  map(line: OpencodeLine): OpencodeMapped[] {
    const out: OpencodeMapped[] = [];
    if (!this.sessionReported && line.sessionID) {
      this.sessionReported = true;
      out.push({ type: "runtime_session_id", id: line.sessionID });
    }
    const p = line.part ?? {};
    if (line.type === "text" && p.text) {
      out.push({ type: "event", event: { kind: "text", messageId: `${p.messageID}:${p.id}`, text: p.text } });
    }
    if (line.type === "tool_use" && p.tool) {
      const id = p.id ?? p.partID ?? "";
      const state = p.state ?? {};
      out.push({ type: "event", event: { kind: "tool_use", toolUseId: id, name: p.tool, summary: summarizeToolInput(p.tool, state.input), input: state.input } });
      if (state.status === "completed" || state.status === "error") {
        const text = typeof state.output === "string" ? state.output : String(state.error ?? "");
        out.push({ type: "event", event: { kind: "tool_result", toolUseId: id, isError: state.status === "error", summary: truncate(text) } });
      }
    }
    if (line.type === "step_finish") {
      this.steps++;
      this.cost += p.cost ?? 0;
      this.usage.inputTokens += p.tokens?.input ?? 0;
      this.usage.outputTokens += p.tokens?.output ?? 0;
      this.usage.cacheReadTokens += p.tokens?.cache?.read ?? 0;
      this.usage.cacheCreationTokens += p.tokens?.cache?.write ?? 0;
      if (p.reason === "stop") out.push(this.turnEnd("success"));
    }
    // Un fallo del proveedor (p. ej. 401 "Invalid credential") llega como línea y el proceso sale con 0:
    // sin esto el turno acabaría en "success" y vacío, sin decir por qué.
    if (line.type === "error") {
      const e = line.error ?? {};
      out.push({ type: "event", event: { kind: "runtime_error", message: `opencode: ${e.data?.message ?? e.name ?? "error"}` } });
      out.push(this.turnEnd("error"));
    }
    return out;
  }

  /** Cierre del turno; si el proceso terminó sin "stop", el adaptador lo cierra como error o interrupción. */
  turnEnd(outcome: "success" | "error" | "interrupted"): OpencodeMapped {
    this.finished = true;
    return { type: "event", event: { kind: "turn_end", outcome, numTurns: this.steps, costUsd: this.cost, usage: { ...this.usage } } };
  }
}

/** Forma mínima de lo que leemos de cada línea (opencode 2.x). */
export type OpencodeLine = {
  type: string;
  sessionID?: string;
  error?: { name?: string; data?: { message?: string } };
  part?: {
    id?: string;
    partID?: string;
    messageID?: string;
    text?: string;
    tool?: string;
    reason?: string;
    cost?: number;
    tokens?: { input?: number; output?: number; cache?: { read?: number; write?: number } };
    state?: { status?: string; input?: unknown; output?: unknown; error?: unknown };
  };
};
