import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { McpConnector, Quota, SessionEvent } from "../../protocol/index.ts";
import { clipOutput, summarizeToolInput, truncate } from "../../shared/tool-summary.ts";

export type MappedItem =
  | { type: "event"; event: SessionEvent }
  | { type: "runtime_session_id"; id: string }
  | { type: "quota"; quota: Quota }
  | { type: "connectors"; connectors: McpConnector[] };

/**
 * Traduce mensajes del Agent SDK a eventos del protocolo de Potion.
 * Tiene estado mínimo: el id del mensaje en streaming (para los text_delta)
 * y si el turno actual fue interrumpido.
 */
export class SdkEventMapper {
  private streamingMessageId = "";
  private interrupted = false;
  /** Hay un turno en curso: desde el primer mensaje tras un result hasta el siguiente result. */
  private turnActive = false;

  constructor(private readonly now: () => number = Date.now) {}

  /**
   * El hub acaba de enviar un mensaje: hay turno aunque el SDK aún no haya emitido nada.
   * Sin esto, interrumpir antes del primer token cerraba el turno como "error" en vez de "interrupted".
   */
  markTurnStarted(): void {
    this.turnActive = true;
  }

  /** Solo cuenta si hay un turno en curso; si no, el siguiente turno saldría marcado como interrumpido. */
  markInterrupted(): void {
    if (this.turnActive) this.interrupted = true;
  }

  map(m: SDKMessage): MappedItem[] {
    this.turnActive = m.type !== "result" && (this.turnActive || TURN_ACTIVITY.has(m.type));
    switch (m.type) {
      case "system":
        if (m.subtype !== "init") return [];
        return [
          { type: "runtime_session_id", id: m.session_id },
          { type: "connectors", connectors: (m.mcp_servers ?? []).map(({ name, status, source }) => ({ name, status, ...(source ? { source } : {}) })) },
        ];
      case "stream_event":
        return this.mapStream(m.event as StreamEvent);
      case "assistant":
        return this.mapAssistant(m.message as AssistantContent);
      case "user":
        return this.mapToolResults(m.message as { content: unknown });
      case "result":
        return [this.mapResult(m)];
      case "rate_limit_event":
        return [{ type: "quota", quota: this.mapQuota(m.rate_limit_info as RateLimitInfo) }];
      default:
        return [];
    }
  }

  private mapStream(e: StreamEvent): MappedItem[] {
    if (e.type === "message_start") this.streamingMessageId = e.message?.id ?? "";
    if (e.type === "content_block_delta" && e.delta?.type === "text_delta" && e.delta.text) {
      return [
        { type: "event", event: { kind: "text_delta", messageId: `${this.streamingMessageId}:${e.index}`, delta: e.delta.text } },
      ];
    }
    return [];
  }

  private mapAssistant(msg: AssistantContent): MappedItem[] {
    return msg.content.flatMap((block, index): MappedItem[] => {
      if (block.type === "text" && block.text) {
        return [{ type: "event", event: { kind: "text", messageId: `${msg.id}:${index}`, text: block.text } }];
      }
      if (block.type === "tool_use") {
        return [
          {
            type: "event",
            event: {
              kind: "tool_use",
              toolUseId: block.id,
              name: block.name,
              summary: summarizeToolInput(block.name, block.input),
              input: block.input,
            },
          },
        ];
      }
      return [];
    });
  }

  private mapToolResults(msg: { content: unknown }): MappedItem[] {
    if (!Array.isArray(msg.content)) return [];
    return msg.content
      .filter((b): b is ToolResultBlock => b?.type === "tool_result")
      .map((b) => ({
        type: "event" as const,
        event: {
          kind: "tool_result" as const,
          toolUseId: b.tool_use_id,
          isError: Boolean(b.is_error),
          summary: truncate(toolResultText(b)),
          output: clipOutput(toolResultText(b)),
        },
      }));
  }

  private mapResult(m: Extract<SDKMessage, { type: "result" }>): MappedItem {
    const outcome = this.interrupted ? "interrupted" : m.subtype === "success" ? "success" : "error";
    this.interrupted = false;
    const u = (m.usage ?? {}) as unknown as Record<string, number | undefined>;
    return {
      type: "event",
      event: {
        kind: "turn_end",
        outcome,
        numTurns: m.num_turns,
        costUsd: m.total_cost_usd ?? 0,
        usage: {
          inputTokens: u.input_tokens ?? 0,
          outputTokens: u.output_tokens ?? 0,
          cacheReadTokens: u.cache_read_input_tokens ?? 0,
          cacheCreationTokens: u.cache_creation_input_tokens ?? 0,
        },
      },
    };
  }

  private mapQuota(info: RateLimitInfo): Quota {
    const win = (w?: { utilization?: number; resetsAt?: number }) =>
      w && typeof w.utilization === "number" ? { utilization: w.utilization, resetsAt: w.resetsAt } : undefined;
    return {
      status: info.status,
      fiveHour: win(info.unifiedWindows?.five_hour),
      sevenDay: win(info.unifiedWindows?.seven_day),
      updatedAt: this.now(),
    };
  }
}

/** Mensajes que indican que el agente está trabajando en un turno. */
const TURN_ACTIVITY = new Set<string>(["stream_event", "assistant", "user"]);

function toolResultText(b: ToolResultBlock): string {
  if (typeof b.content === "string") return b.content;
  if (Array.isArray(b.content)) return b.content.map((c) => (c?.type === "text" ? c.text : `[${c?.type}]`)).join(" ");
  return "";
}

// Formas mínimas de lo que leemos del SDK (sus tipos completos vienen de la API de Messages).
type StreamEvent = {
  type: string;
  index?: number;
  message?: { id?: string };
  delta?: { type?: string; text?: string };
};
type AssistantContent = {
  id: string;
  content: Array<{ type: string; text?: string; id: string; name: string; input: unknown }>;
};
type ToolResultBlock = {
  type: "tool_result";
  tool_use_id: string;
  is_error?: boolean;
  content?: string | Array<{ type: string; text?: string }>;
};
type RateLimitInfo = {
  status: string;
  unifiedWindows?: Record<string, { utilization?: number; resetsAt?: number }>;
};
