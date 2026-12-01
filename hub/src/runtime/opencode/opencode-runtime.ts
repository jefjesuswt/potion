import type { ModelOption, RuntimeUsage, SessionSettings, SlashCommand } from "../../protocol/index.ts";
import { opencodeMajor } from "./opencode-version.ts";
import { opencodeSources, parseSlash, scanCommands } from "../slash-commands.ts";
import { readLines } from "../../shared/read-lines.ts";
import type { AgentRuntime, AgentSession, RuntimeCallbacks, RuntimeStartSpec } from "../agent-runtime.ts";
import { OpencodeEventMapper, type OpencodeLine } from "./opencode-event-mapper.ts";
import { parseModels, parseUsage, usageQuery } from "./opencode-info.ts";

/** Un proceso `opencode run`: sus líneas de salida, su fin y cómo matarlo. Inyectable para tests. */
export type OpencodeProcess = { lines: AsyncIterable<string>; exited: Promise<number>; stderr: Promise<string>; kill(): void };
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
    let current: { proc: OpencodeProcess; interrupted: boolean } | null = null;
    const pending: string[] = [];
    let stopped = false;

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

    const runTurn = async (text: string) => {
      // opencode no tiene system prompt por CLI: las instrucciones de la persona van al inicio del primer mensaje.
      // `opencode run` no interpreta "/nombre": va como --command, y el resto, como sus argumentos.
      // ponytail: un comando en el primer turno no lleva las instrucciones de la persona; las lleva el siguiente mensaje.
      const slash = parseSlash(text);
      // 2.x no tiene --command: el /comando va tal cual como mensaje.
      const message = slash && !v2 ? slash.args : firstTurn && spec.systemPromptAppend && !slash ? `${spec.systemPromptAppend}\n\n---\n\n${text}` : text;
      if (!slash) firstTurn = false;
      // El mensaje va por stdin: como argumento, en Windows unas comillas dentro rompen la línea de órdenes
      // (opencode es un .exe intermedio de bun) y el modelo recibe el texto mutilado.
      const turn = { proc: this.spawn(args(v2 ? undefined : slash?.name), spec.projectDir, message), interrupted: false };
      current = turn;
      // Al copiar (--fork) aún no conocemos el id de la copia: el mapper debe informar el sessionID que devuelva opencode.
      const mapper = new OpencodeEventMapper(forkPending ? undefined : runtimeSessionId);
      try {
        for await (const raw of turn.proc.lines) {
          const line = parseLine(raw);
          if (!line) continue;
          for (const item of mapper.map(line)) {
            if (item.type === "runtime_session_id") {
              runtimeSessionId = item.id;
              forkPending = false;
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
          cb.onEvent({ kind: "runtime_error", message: `opencode exited with code ${code}${err ? `: ${err}` : ""}` });
        }
        const end = mapper.turnEnd(turn.interrupted ? "interrupted" : code === 0 ? "success" : "error");
        if (end.type === "event") cb.onEvent(end.event);
      }
      current = null;
      const next = pending.shift();
      if (next !== undefined && !stopped) void runTurn(next);
    };

    return {
      // Sin steer: si hay un turno en curso, el mensaje espera al siguiente.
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

function parseLine(raw: string): OpencodeLine | null {
  const s = raw.trim();
  if (!s.startsWith("{")) return null;
  try {
    return JSON.parse(s) as OpencodeLine;
  } catch {
    return null;
  }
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
