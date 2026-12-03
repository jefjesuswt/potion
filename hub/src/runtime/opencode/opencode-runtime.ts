import type { ModelOption, RuntimeUsage, SessionSettings, SlashCommand } from "../../protocol/index.ts";
import { opencodeMajor } from "./opencode-version.ts";
import { opencodeSources, parseSlash, scanCommands } from "../slash-commands.ts";
import { readLines } from "../../shared/read-lines.ts";
import type { AgentRuntime, AgentSession, RuntimeCallbacks, RuntimeStartSpec } from "../agent-runtime.ts";
import { createTurnSession, type TurnProcess } from "../process-turn-session.ts";
import { OpencodeEventMapper, type OpencodeLine } from "./opencode-event-mapper.ts";
import { parseModels, parseUsage, usageQuery } from "./opencode-info.ts";

/** Un proceso `opencode run`: sus líneas de salida, su fin y cómo matarlo. Inyectable para tests. */
export type OpencodeProcess = TurnProcess;
export type SpawnOpencode = (args: string[], cwd: string, stdin: string) => OpencodeProcess;

/** Una orden corta de opencode (`models`, `db`) y su salida. Inyectable para tests. */
export type RunOpencode = (args: string[]) => Promise<string>;

/** `major`: versión mayor de la CLI (ver opencode-version.ts); sin ella, se pregunta a `opencode --version`. */
export type OpencodeRuntimeOptions = { executable: string; spawn?: SpawnOpencode; cli?: RunOpencode; major?: number };

/**
 * Adaptador de AgentRuntime sobre `opencode run --format json` (opencode 2.x).
 * Cada mensaje es un proceso; la conversación sigue con `-s <sessionID>`.
 * Capacidades: sin steer (los mensajes durante un turno se encolan), sin herramientas del hub
 * y sin contar para el límite de sesiones de Claude. Interrumpir mata el proceso del turno.
 * Ajustes en vivo: cada turno es un proceso nuevo, así que modelo, esfuerzo y modo valen desde el siguiente.
 * Permisos: los decide opencode según el agente (ver settingsArgs); el hub no los recibe.
 */
export class OpencodeRuntime implements AgentRuntime {
  readonly capabilities = { steer: false, hubTools: false, liveSettings: true } as const;
  private readonly spawn: SpawnOpencode;
  private readonly major: number;
  private readonly cli: RunOpencode;

  constructor(opts: OpencodeRuntimeOptions) {
    this.spawn = opts.spawn ?? bunSpawn(opts.executable);
    this.major = opts.major ?? (opts.spawn ? 1 : opencodeMajor(opts.executable));
    this.cli = opts.cli ?? ((args) => new Response(Bun.spawn([opts.executable, ...args], { stdout: "pipe", stderr: "ignore" }).stdout).text());
  }

  /**
   * `--verbose` trae nombre y esfuerzos; opencode 2.3 lo quitó (imprime la ayuda), y entonces se usa
   * `opencode models`, que da solo los ids (sin esfuerzos).
   */
  async listModels(): Promise<ModelOption[]> {
    const verbose = parseModels(await this.cli(["models", "--verbose"]));
    return verbose.length ? verbose : parseModels(await this.cli(["models"]));
  }

  async sessionTitle(runtimeSessionId: string): Promise<string | undefined> {
    const raw = await this.cli(["session", "list", "--format", "json", "-n", "50"]).catch(() => "");
    return opencodeTitle(raw, runtimeSessionId);
  }

  async usage(): Promise<RuntimeUsage> {
    return parseUsage(await this.cli(["db", usageQuery(Date.now())]));
  }

  commands(projectDir: string): SlashCommand[] {
    return scanCommands(opencodeSources(projectDir));
  }

  start(spec: RuntimeStartSpec, cb: RuntimeCallbacks): AgentSession {
    let settings = spec.settings;
    let runtimeSessionId = spec.resumeId;
    let forkPending = Boolean(spec.resumeId && spec.fork);
    let firstTurn = !spec.resumeId;

    const v2 = this.major >= 2;
    const args = (command?: string) => [
      "run",
      ...(command && !v2 ? ["--command", command] : []),
      "--format",
      "json",
      // 1.x: --dir explícito, porque no hace caso del cwd del proceso (usaba la carpeta desde la que arrancó el
      // hub, y un worker de un worktree acababa escribiendo en el repo del hub). 2.x quitó --dir y usa el cwd.
      ...(v2 ? [] : ["--dir", spec.projectDir]),
      ...settingsArgs(settings, spec.persona.agent, this.major),
      // Sin --title: opencode genera el título de la sesión, y el hub lo recoge (sessionTitle).
      ...(runtimeSessionId ? (forkPending ? ["--session", runtimeSessionId, "--fork"] : ["-s", runtimeSessionId]) : []),
    ];

    return createTurnSession<OpencodeLine>(
      {
        label: "opencode",
        startTurn: (text) => {
          // opencode no tiene system prompt por CLI: las instrucciones de la persona van al inicio del primer mensaje.
          // `opencode run` no interpreta "/nombre": va como --command, y el resto, como sus argumentos.
          // ponytail: un comando en el primer turno no lleva las instrucciones de la persona; las lleva el siguiente mensaje.
          const slash = parseSlash(text);
          // 2.x no tiene --command: el /comando va tal cual como mensaje.
          const message = slash && !v2 ? slash.args : firstTurn && spec.systemPromptAppend && !slash ? `${spec.systemPromptAppend}\n\n---\n\n${text}` : text;
          if (!slash) firstTurn = false;
          // El mensaje va por stdin: como argumento, en Windows unas comillas dentro rompen la línea de órdenes
          // (opencode es un .exe intermedio de bun) y el modelo recibe el texto mutilado.
          const proc = this.spawn(args(v2 ? undefined : slash?.name), spec.projectDir, message);
          // Al copiar (--fork) aún no conocemos el id de la copia: el mapper debe informar el sessionID que devuelva opencode.
          return { proc, mapper: new OpencodeEventMapper(forkPending ? undefined : runtimeSessionId) };
        },
        onRuntimeSessionId: (id) => {
          runtimeSessionId = id;
          forkPending = false;
        },
        configure: (next) => (settings = next),
      },
      cb,
    );
  }
}

/**
 * Ajustes de Potion → flags de `opencode run`. El esfuerzo es la `--variant` del modelo (1.x) o `#variant` en el modelo (2.x). El modo elige el
 * agente: Plan → el agente "plan" (solo lectura); el resto, el de la persona (por defecto "build"). Auto
 * añade `--auto`, que aprueba lo que opencode preguntaría y no está denegado.
 */
export function settingsArgs(settings: SessionSettings, personaAgent?: string, major = 1): string[] {
  const agent = settings.permissionMode === "plan" ? "plan" : personaAgent;
  const model = settings.model && settings.model !== "default" ? settings.model : undefined;
  // 2.x: el esfuerzo va dentro del modelo (provider/model#variant); sin modelo explícito no se puede fijar.
  const v2 = major >= 2;
  return [
    ...(model ? ["-m", v2 && settings.effort ? `${model}#${settings.effort}` : model] : []),
    ...(!v2 && settings.effort ? ["--variant", settings.effort] : []),
    ...(agent ? ["--agent", agent] : []),
    ...(settings.permissionMode === "auto" ? ["--auto"] : []),
  ];
}

/** Lanzador real con Bun.spawn: lee stdout línea a línea. */
function bunSpawn(executable: string): SpawnOpencode {
  return (args, cwd, stdin) => {
    const proc = Bun.spawn([executable, ...args], { cwd, stdout: "pipe", stderr: "pipe", stdin: new Blob([stdin]) });
    return {
      lines: readLines(proc.stdout),
      exited: proc.exited,
      stderr: new Response(proc.stderr).text(),
      kill: () => proc.kill(),
    };
  };
}

/** El título de una sesión en `opencode session list --format json`; el de por defecto ("New session - …") no cuenta. */
export function opencodeTitle(json: string, runtimeSessionId: string): string | undefined {
  try {
    const title = (JSON.parse(json) as { id: string; title?: string }[]).find((s) => s.id === runtimeSessionId)?.title?.trim();
    return title && !/^new session(\s|$)/i.test(title) ? title : undefined;
  } catch {
    return undefined;
  }
}
