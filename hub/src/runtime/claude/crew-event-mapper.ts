import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { CrewEvent } from "../agent-runtime.ts";

const ENDED: Record<string, "done" | "failed" | "stopped"> = { completed: "done", failed: "failed", killed: "stopped", stopped: "stopped" };

type Usage = { input_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
type Block = { type?: string; id?: string };

/**
 * Saca de los mensajes del Agent SDK lo que sigue el panel de subagentes (docs/features/plan-y-subagentes.md):
 * las tareas `local_agent` (`task_*`) y, de cada mensaje del modelo, quién lo dijo (`parent_tool_use_id`),
 * con qué modelo, cuánto contexto llevaba y qué herramientas pidió (para saber quién llama a `progress`/`step`).
 */
export class CrewEventMapper {
  /** task_id de los subagentes vistos: los demás `task_*` (shells, monitores…) no son suyos. */
  private readonly agents = new Set<string>();

  map(m: SDKMessage): CrewEvent[] {
    if (m.type === "assistant") return [this.frame(m)];
    if (m.type !== "system") return [];
    switch (m.subtype) {
      case "task_started":
        if (m.task_type !== "local_agent") return [];
        this.agents.add(m.task_id);
        return [{
          kind: "agent_started", taskId: m.task_id, toolUseId: m.tool_use_id, type: m.subagent_type ?? "agent",
          description: m.description, depth: m.spawn_depth ?? 1,
        }];
      case "task_progress":
        if (!this.agents.has(m.task_id)) return [];
        return [{
          kind: "agent_progress", taskId: m.task_id, tokens: m.usage.total_tokens, toolUses: m.usage.tool_uses,
          durationMs: m.usage.duration_ms, lastTool: m.last_tool_name, summary: m.summary,
        }];
      case "task_updated": {
        const status = m.patch.status && ENDED[m.patch.status];
        return this.agents.has(m.task_id) && status ? [{ kind: "agent_ended", taskId: m.task_id, status }] : [];
      }
      case "task_notification":
        if (!this.agents.has(m.task_id)) return [];
        return [{
          kind: "agent_ended", taskId: m.task_id, status: ENDED[m.status] ?? "done", summary: m.summary || undefined,
          tokens: m.usage?.total_tokens, toolUses: m.usage?.tool_uses, durationMs: m.usage?.duration_ms,
        }];
      default:
        return [];
    }
  }

  private frame(m: Extract<SDKMessage, { type: "assistant" }>): CrewEvent {
    const msg = m.message as { model?: string; usage?: Usage; content?: Block[] };
    const u = msg.usage;
    const context = u ? (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) : undefined;
    const toolUseIds = (msg.content ?? []).filter((b) => b.type === "tool_use" && b.id).map((b) => b.id as string);
    return { kind: "frame", parentToolUseId: m.parent_tool_use_id, model: msg.model, contextTokens: context, toolUseIds };
  }
}
