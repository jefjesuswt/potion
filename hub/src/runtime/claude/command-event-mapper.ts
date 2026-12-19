import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { CommandReport } from "../agent-runtime.ts";

const ENDED: Record<string, CommandReport["status"]> = { completed: "completed", failed: "failed", killed: "stopped", stopped: "stopped" };

/**
 * Saca de los mensajes `task_*` del SDK los comandos de shell que quedan en segundo plano
 * (Bash con `run_in_background`, o uno en primer plano que se mandó al fondo). Los subagentes no cuentan.
 */
export class CommandEventMapper {
  /** Descripción de cada comando de shell visto, por si pasa al fondo después de empezar. */
  private readonly shells = new Map<string, string>();

  map(m: SDKMessage): CommandReport | null {
    if (m.type !== "system") return null;
    switch (m.subtype) {
      case "task_started":
        if (m.task_type !== "local_bash") return null;
        this.shells.set(m.task_id, m.description);
        return m.is_backgrounded ? { commandId: m.task_id, description: m.description, status: "running" } : null;
      case "task_updated": {
        if (!this.shells.has(m.task_id)) return null;
        if (m.patch.is_backgrounded) return { commandId: m.task_id, description: this.shells.get(m.task_id), status: "running" };
        const status = m.patch.status && ENDED[m.patch.status];
        return status ? { commandId: m.task_id, status } : null;
      }
      case "task_notification":
        return this.shells.has(m.task_id) ? { commandId: m.task_id, status: ENDED[m.status] } : null;
      default:
        return null;
    }
  }
}
