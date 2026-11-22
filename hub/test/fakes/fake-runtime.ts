import type { AgentRuntime, AgentSession, PermissionAnswer, RuntimeCallbacks, RuntimeStartSpec } from "../../src/runtime/agent-runtime.ts";

export type FakeSession = {
  spec: RuntimeStartSpec;
  cb: RuntimeCallbacks;
  sent: { text: string; mode: "steer" | "queue" }[];
  interrupted: number;
  stopped: boolean;
  /** Simula un turno completo con una respuesta de texto. */
  reply(text: string): void;
  /** Simula que el agente pide permiso para una herramienta. */
  ask(toolName: string, input: Record<string, unknown>): Promise<PermissionAnswer>;
};

const ZERO_USAGE = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };

/** Runtime falso y controlable desde el test: no gasta cuota ni lanza procesos. */
export class FakeRuntime implements AgentRuntime {
  readonly sessions: FakeSession[] = [];
  private seq = 0;

  start(spec: RuntimeStartSpec, cb: RuntimeCallbacks): AgentSession {
    const n = ++this.seq;
    const s: FakeSession = {
      spec,
      cb,
      sent: [],
      interrupted: 0,
      stopped: false,
      reply(text) {
        cb.onEvent({ kind: "text", messageId: `m${n}`, text });
        cb.onEvent({ kind: "turn_end", outcome: "success", numTurns: 1, costUsd: 0, usage: ZERO_USAGE });
      },
      ask(toolName, input) {
        return cb.askPermission({ requestId: `req-${n}-${toolName}`, toolName, input, canRemember: true }, new AbortController().signal);
      },
    };
    this.sessions.push(s);
    cb.onRuntimeSessionId(`runtime-${n}`);
    return {
      send: (text, mode) => void s.sent.push({ text, mode }),
      // Como el real: el turno cortado termina con un turn_end "interrupted", algo después.
      interrupt: async () => {
        s.interrupted++;
        setTimeout(() => cb.onEvent({ kind: "turn_end", outcome: "interrupted", numTurns: 1, costUsd: 0, usage: ZERO_USAGE }), 20);
      },
      stop: () => void (s.stopped = true),
    };
  }

  get last(): FakeSession {
    const s = this.sessions.at(-1);
    if (!s) throw new Error("no hay sesiones");
    return s;
  }
}
