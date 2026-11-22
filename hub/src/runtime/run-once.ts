import type { Quota, SessionEvent } from "../protocol/index.ts";
import type { AgentRuntime, PermissionAnswer, RuntimeStartSpec } from "./agent-runtime.ts";

export type OnceResult = {
  /** Texto final del agente (los bloques de texto del turno, unidos). */
  text: string;
  outcome: "success" | "error" | "interrupted" | "timeout";
  events: SessionEvent[];
  costUsd: number;
};

/**
 * Ejecuta un único turno en un runtime, fuera de las sesiones del hub (no aparece en la app),
 * y devuelve lo que respondió. Lo usan los evals. Los permisos se deniegan: es una ejecución aislada.
 */
export function runOnce(runtime: AgentRuntime, spec: RuntimeStartSpec, prompt: string, opts: { timeoutMs?: number; onQuota?: (q: Quota) => void } = {}): Promise<OnceResult> {
  return new Promise((resolve) => {
    const events: SessionEvent[] = [];
    const texts: string[] = [];
    let settled = false;
    const finish = (outcome: OnceResult["outcome"], costUsd = 0) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      session.stop();
      resolve({ text: texts.join("\n").trim(), outcome, events, costUsd });
    };
    const session = runtime.start(spec, {
      onEvent: (e) => {
        events.push(e);
        if (e.kind === "text") texts.push(e.text);
        if (e.kind === "turn_end") finish(e.outcome, e.costUsd);
      },
      onRuntimeSessionId: () => {},
      onQuota: (q) => opts.onQuota?.(q),
      onExit: (error) => {
        if (error) events.push({ kind: "runtime_error", message: error });
        finish("error");
      },
      askPermission: async (): Promise<PermissionAnswer> => ({ behavior: "deny", message: "En esta ejecución no hay permisos disponibles." }),
    });
    const timer = setTimeout(() => finish("timeout"), opts.timeoutMs ?? 300_000);
    session.send(prompt, "steer");
  });
}
