import type { SessionEvent } from "../../protocol/index.ts";
import { summarizeToolInput, truncate } from "../../shared/tool-summary.ts";

export type AgyMapped = { type: "event"; event: SessionEvent } | { type: "runtime_session_id"; id: string };

/**
 * Traduce las líneas NDJSON de `agy --output-format stream-json` al protocolo de Potion.
 * Una instancia por turno: emite deltas en vivo (`text_delta`), el texto final al cerrarse cada paso
 * `agent_response`, herramientas si aparecen y el `turn_end` al llegar `result` (o `error`).
 */
export class AgyEventMapper {
  private sessionReported: boolean;
  private readonly buffers = new Map<number, string>();
  private readonly toolsStarted = new Set<number>();
  private emittedText = false;
  private lastUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
  private turns = 0;
  finished = false;

  constructor(knownConversationId?: string) {
    this.sessionReported = Boolean(knownConversationId);
  }

  map(line: AgyLine): AgyMapped[] {
    const out: AgyMapped[] = [];
    const convId = line.conversation_id ?? line.step_update?.conversation_id ?? line.result?.conversation_id;
    if (!this.sessionReported && convId) {
      this.sessionReported = true;
      out.push({ type: "runtime_session_id", id: convId });
    }

    if (line.event === "step_update" && line.step_update) {
      const s = line.step_update;
      const idx = s.step_index ?? 0;
      if (s.usage) this.recordUsage(s.usage);

      if (s.step_type === "agent_response" || s.step_type === "planner_response") {
        const messageId = `agy-${idx}`;
        if (s.text_delta) {
          this.buffers.set(idx, (this.buffers.get(idx) ?? "") + s.text_delta);
          out.push({ type: "event", event: { kind: "text_delta", messageId, delta: s.text_delta } });
        }
        if (s.state === "DONE") {
          const full = (this.buffers.get(idx) ?? "").trim();
          this.buffers.delete(idx);
          if (full) {
            this.emittedText = true;
            out.push({ type: "event", event: { kind: "text", messageId, text: full } });
          }
        }
      } else if (s.tool_name) {
        const toolUseId = `agy-tool-${idx}`;
        if (!this.toolsStarted.has(idx)) {
          this.toolsStarted.add(idx);
          out.push({
            type: "event",
            event: { kind: "tool_use", toolUseId, name: s.tool_name, summary: summarizeToolInput(s.tool_name, s.tool_input), input: s.tool_input },
          });
        }
        if (s.state === "DONE" || s.state === "ERROR") {
          const text = typeof s.tool_output === "string" ? s.tool_output : String(s.error ?? "");
          out.push({ type: "event", event: { kind: "tool_result", toolUseId, isError: s.state === "ERROR", summary: truncate(text) } });
        }
      }
    }

    if (line.event === "result" && line.result) {
      const r = line.result;
      if (r.usage) this.recordUsage(r.usage);
      this.turns = r.num_turns ?? Math.max(1, this.turns);
      const ok = !r.status || r.status.toUpperCase() === "SUCCESS";
      if (ok) {
        const fallback = r.response?.trim();
        if (!this.emittedText && fallback) {
          this.emittedText = true;
          out.push({ type: "event", event: { kind: "text", messageId: "agy-result", text: fallback } });
        }
        out.push(this.turnEnd("success"));
      } else {
        const msg = r.error || r.response?.trim() || `agy status ${r.status}`;
        out.push({ type: "event", event: { kind: "runtime_error", message: `agy: ${msg}` } });
        out.push(this.turnEnd("error"));
      }
    }

    if (line.event === "error") {
      const msg = typeof line.error === "string" ? line.error : (line.error?.message ?? "error");
      out.push({ type: "event", event: { kind: "runtime_error", message: `agy: ${msg}` } });
      out.push(this.turnEnd("error"));
    }

    return out;
  }

  turnEnd(outcome: "success" | "error" | "interrupted"): AgyMapped {
    this.finished = true;
    return {
      type: "event",
      event: { kind: "turn_end", outcome, numTurns: this.turns || 1, costUsd: 0, usage: { ...this.lastUsage } },
    };
  }

  private recordUsage(u: AgyUsage): void {
    this.lastUsage = {
      inputTokens: u.input_tokens ?? this.lastUsage.inputTokens,
      outputTokens: u.output_tokens ?? this.lastUsage.outputTokens,
      cacheReadTokens: u.cache_read_tokens ?? this.lastUsage.cacheReadTokens,
      cacheCreationTokens: 0,
    };
  }
}

type AgyUsage = {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_tokens?: number;
};

/** Forma mínima de las líneas NDJSON emitidas por `agy --output-format stream-json`. */
export type AgyLine = {
  event: string;
  conversation_id?: string;
  error?: string | { message?: string };
  step_update?: {
    conversation_id?: string;
    step_index?: number;
    state?: string;
    step_type?: string;
    text_delta?: string;
    tool_name?: string;
    tool_input?: unknown;
    tool_output?: unknown;
    error?: string;
    usage?: AgyUsage;
  };
  result?: {
    conversation_id?: string;
    status?: string;
    response?: string;
    error?: string;
    num_turns?: number;
    usage?: AgyUsage;
  };
};
