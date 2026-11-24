import type { ModelOption, SlashCommand } from "../../protocol/index.ts";
import { agySources, scanCommands } from "../slash-commands.ts";
import { readLines } from "../../shared/read-lines.ts";
import type { AgentRuntime, AgentSession, RuntimeCallbacks, RuntimeStartSpec } from "../agent-runtime.ts";
import { AgyEventMapper, type AgyLine } from "./agy-event-mapper.ts";
import { agySettingsArgs, parseAgyModels } from "./agy-info.ts";

/** Un proceso `agy --output-format stream-json`: líneas de salida, código de salida y kill. Inyectable para tests. */
export type AgyProcess = { lines: AsyncIterable<string>; exited: Promise<number>; stderr: Promise<string>; kill(): void };
export type SpawnAgy = (args: string[], cwd: string) => AgyProcess;
export type RunAgy = (args: string[]) => Promise<string>;

export type AgyRuntimeOptions = { executable: string; spawn?: SpawnAgy; cli?: RunAgy };

/**
 * Adaptador de AgentRuntime sobre el CLI de Antigravity (`agy`), que da acceso a Gemini (y otros modelos
 * de Antigravity) con streaming NDJSON y continuación de conversación vía `--conversation <id>`.
 * Cada mensaje lanza un turno; si llega otro mientras corre, se encola. Los ajustes aplican en el turno siguiente.
 */
export class AgyRuntime implements AgentRuntime {
  readonly capabilities = { steer: false, hubTools: false, liveSettings: true } as const;
  private readonly spawn: SpawnAgy;
  private readonly cli: RunAgy;

  constructor(opts: AgyRuntimeOptions) {
    this.spawn = opts.spawn ?? bunSpawn(opts.executable);
    this.cli = opts.cli ?? ((args) => new Response(Bun.spawn([opts.executable, ...args], { stdout: "pipe", stderr: "ignore" }).stdout).text());
  }

  async listModels(): Promise<ModelOption[]> {
    return parseAgyModels(await this.cli(["models"]));
  }

  /** Los workflows de agy se invocan escribiendo "/nombre" en el prompt. */
  commands(projectDir: string): SlashCommand[] {
    return scanCommands(agySources(projectDir));
  }

  start(spec: RuntimeStartSpec, cb: RuntimeCallbacks): AgentSession {
    let settings = spec.settings;
    let conversationId = spec.resumeId;
    let firstTurn = !spec.resumeId;
    let current: { proc: AgyProcess; interrupted: boolean } | null = null;
    const pending: string[] = [];
    let stopped = false;

    const buildArgs = (message: string) => [
      "--output-format",
      "stream-json",
      ...agySettingsArgs(settings),
      ...(conversationId ? ["--conversation", conversationId] : []),
      // `-p=<prompt>` evita que Go `flag` confunda prompts que empiezan por `-` con otra bandera.
      `-p=${message}`,
    ];

    const runTurn = async (text: string) => {
      const message = firstTurn && spec.systemPromptAppend ? `${spec.systemPromptAppend}\n\n---\n\n${text}` : text;
      firstTurn = false;
      const turn = { proc: this.spawn(buildArgs(message), spec.projectDir), interrupted: false };
      current = turn;
      const mapper = new AgyEventMapper(conversationId);
      try {
        for await (const raw of turn.proc.lines) {
          const line = parseLine(raw);
          if (!line) continue;
          for (const item of mapper.map(line)) {
            if (item.type === "runtime_session_id") {
              conversationId = item.id;
              cb.onRuntimeSessionId(item.id);
            } else cb.onEvent(item.event);
          }
        }
      } catch {
        // la lectura se corta al matar el proceso; el cierre se decide abajo
      }
      const code = await turn.proc.exited;
      if (!mapper.finished) {
        if (!turn.interrupted && code !== 0) {
          const err = (await turn.proc.stderr).trim().split("\n").slice(-3).join(" ");
          cb.onEvent({ kind: "runtime_error", message: `agy terminó con código ${code}${err ? `: ${err}` : ""}` });
        }
        const end = mapper.turnEnd(turn.interrupted ? "interrupted" : code === 0 ? "success" : "error");
        if (end.type === "event") cb.onEvent(end.event);
      }
      current = null;
      const next = pending.shift();
      if (next !== undefined && !stopped) void runTurn(next);
    };

    return {
      send(text) {
        if (stopped) return;
        if (current) pending.push(text);
        else void runTurn(text);
      },
      async interrupt() {
        if (!current) return;
        current.interrupted = true;
        current.proc.kill();
        await current.proc.exited;
      },
      async configure(next) {
        settings = next;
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
}

function parseLine(raw: string): AgyLine | null {
  const s = raw.trim();
  if (!s.startsWith("{")) return null;
  try {
    return JSON.parse(s) as AgyLine;
  } catch {
    return null;
  }
}

function bunSpawn(executable: string): SpawnAgy {
  return (args, cwd) => {
    const proc = Bun.spawn([executable, ...args], { cwd, stdout: "pipe", stderr: "pipe", stdin: "ignore" });
    return {
      lines: readLines(proc.stdout),
      exited: proc.exited,
      stderr: new Response(proc.stderr).text(),
      kill: () => proc.kill(),
    };
  };
}
