import type {
  AgentRuntime,
  AgentSession,
  PermissionAnswer,
  RuntimeCallbacks,
  RuntimeCapabilities,
  RuntimeStartSpec,
} from "../../src/runtime/agent-runtime.ts";
import type { SessionSettings, SlashCommand } from "../../src/protocol/index.ts";

export type FakeSession = {
  spec: RuntimeStartSpec;
  cb: RuntimeCallbacks;
  sent: { text: string; mode: "steer" | "queue"; attachments?: { id: string; name: string; path: string }[] }[];
  interrupted: number;
  stopped: boolean;
  /** Ajustes aplicados en vivo con configure(). */
  configured: SessionSettings[];
  /** Simula un turno completo con una respuesta de texto. */
  reply(text: string): void;
  /** Simula que el agente pide permiso para una herramienta. */
  ask(toolName: string, input: Record<string, unknown>, requestId?: string): Promise<PermissionAnswer>;
};

const ZERO_USAGE = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };

/** Runtime falso y controlable desde el test: no gasta cuota ni lanza procesos. */
export class FakeRuntime implements AgentRuntime {
  readonly sessions: FakeSession[] = [];
  private seq = 0;

  readonly capabilities: RuntimeCapabilities;

  /** `interruptClosesTurn: false` simula un runtime que nunca emite el turn_end tras interrumpir. */
  constructor(private readonly opts: { interruptClosesTurn?: boolean; capabilities?: Partial<RuntimeCapabilities>; commands?: SlashCommand[] } = {}) {
    this.capabilities = { steer: true, hubTools: true, liveSettings: true, ...opts.capabilities };
  }

  /** Los comandos que este runtime falso dice tener (integrado, skill, proyecto…). */
  commands(): SlashCommand[] {
    return this.opts.commands ?? [];
  }

  start(spec: RuntimeStartSpec, cb: RuntimeCallbacks): AgentSession {
    const n = ++this.seq;
    let turnActive = false;
    const s: FakeSession = {
      spec,
      cb,
      sent: [],
      interrupted: 0,
      stopped: false,
      configured: [],
      reply(text) {
        turnActive = false;
        cb.onEvent({ kind: "text", messageId: `m${n}`, text });
        cb.onEvent({ kind: "turn_end", outcome: "success", numTurns: 1, costUsd: 0, usage: ZERO_USAGE });
      },
      ask(toolName, input, requestId = `req-${n}-${toolName}`) {
        return cb.askPermission({ requestId, toolName, input, canRemember: true }, new AbortController().signal);
      },
    };
    this.sessions.push(s);
    cb.onRuntimeSessionId(spec.resumeId && !spec.fork ? spec.resumeId : `runtime-${n}`);
    return {
      send: (text, mode, attachments) => {
        s.sent.push(attachments?.length ? { text, mode, attachments: attachments.map((a) => ({ id: a.id, name: a.name, path: a.path })) } : { text, mode });
        turnActive = true;
      },
      // Como el real: el turno cortado termina con un turn_end "interrupted", algo después.
      // Sin turno en curso no hay nada que cerrar, así que no emite nada.
      interrupt: async () => {
        s.interrupted++;
        if (!turnActive || this.opts.interruptClosesTurn === false) return;
        turnActive = false;
        setTimeout(() => cb.onEvent({ kind: "turn_end", outcome: "interrupted", numTurns: 1, costUsd: 0, usage: ZERO_USAGE }), 20);
      },
      stop: () => void (s.stopped = true),
      configure: async (settings) => void s.configured.push(settings),
    };
  }

  get last(): FakeSession {
    const s = this.sessions.at(-1);
    if (!s) throw new Error("no hay sesiones");
    return s;
  }
}
