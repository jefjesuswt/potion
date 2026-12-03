import type { ModelOption, SlashCommand } from "../../protocol/index.ts";
import { agySources, scanCommands } from "../slash-commands.ts";
import { spawnAndWait, spawnLines } from "../../shared/run-command.ts";
import type { AgentRuntime, AgentSession, RuntimeCallbacks, RuntimeStartSpec } from "../agent-runtime.ts";
import { createTurnSession, type TurnProcess } from "../process-turn-session.ts";
import { AgyEventMapper, type AgyLine } from "./agy-event-mapper.ts";
import { agySettingsArgs, parseAgyModels } from "./agy-info.ts";

/** Un proceso `agy --output-format stream-json`: líneas de salida, código de salida y kill. Inyectable para tests. */
export type AgyProcess = TurnProcess;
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
    this.spawn = opts.spawn ?? ((args, cwd) => spawnLines([opts.executable, ...args], { cwd }));
    this.cli = opts.cli ?? (async (args) => (await spawnAndWait([opts.executable, ...args])).out);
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

    const buildArgs = (message: string) => [
      "--output-format",
      "stream-json",
      ...agySettingsArgs(settings),
      ...(conversationId ? ["--conversation", conversationId] : []),
      // `-p=<prompt>` evita que Go `flag` confunda prompts que empiezan por `-` con otra bandera.
      `-p=${message}`,
    ];

    return createTurnSession<AgyLine>(
      {
        label: "agy",
        startTurn: (text) => {
          const message = firstTurn && spec.systemPromptAppend ? `${spec.systemPromptAppend}\n\n---\n\n${text}` : text;
          firstTurn = false;
          return { proc: this.spawn(buildArgs(message), spec.projectDir), mapper: new AgyEventMapper(conversationId) };
        },
        onRuntimeSessionId: (id) => (conversationId = id),
        configure: (next) => (settings = next),
      },
      cb,
    );
  }
}
