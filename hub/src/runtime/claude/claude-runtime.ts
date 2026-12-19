import {
  createSdkMcpServer,
  getSessionInfo,
  query,
  tool,
  type CanUseTool,
  type HookCallback,
  type Options,
  type PermissionUpdate,
  type SDKUserMessage,
  type SettingSource,
} from "@anthropic-ai/claude-agent-sdk";
import { InputQueue } from "../../shared/input-queue.ts";
import type { SessionSettings, SlashCommand } from "../../protocol/index.ts";
import { claudeCommandList, claudeSources, scanCommands } from "../slash-commands.ts";
import { claudeContent } from "../../attachments/to-runtime.ts";
import type { AgentRuntime, AgentSession, HubTool, HubToolCall, RuntimeCallbacks, RuntimeStartSpec } from "../agent-runtime.ts";

/** Nombre del servidor MCP con las herramientas del hub: Claude las ve como `mcp__potion__<nombre>`. */
const HUB_MCP = "potion";
import { SdkEventMapper } from "./sdk-event-mapper.ts";
import { ASK_USER_QUESTION, askDraft, askUpdatedInput } from "./ask-user-question.ts";
import { CommandEventMapper } from "./command-event-mapper.ts";
import { CrewEventMapper } from "./crew-event-mapper.ts";
import { destructiveParts } from "../../permissions/blast-radius.ts";

type CommandOutputReader = { getTaskOutput(commandId: string): Promise<{ output: string; truncated: boolean }> };

export type ClaudeRuntimeOptions = {
  /** Binario oficial de Claude Code ya instalado y con sesión iniciada. */
  executable: string;
  settingSources: SettingSource[];
};

/** Adaptador de AgentRuntime sobre el Agent SDK oficial (ver docs/decisions/0001). */
export class ClaudeRuntime implements AgentRuntime {
  readonly capabilities = { steer: true, hubTools: true, liveSettings: true } as const;

  constructor(private readonly opts: ClaudeRuntimeOptions) {}

  /** `summary` es el título propio, el generado o el primer prompt: solo vale si no es el primer prompt. */
  async sessionTitle(runtimeSessionId: string, projectDir: string): Promise<string | undefined> {
    const info = await getSessionInfo(runtimeSessionId, { dir: projectDir }).catch(() => undefined);
    if (!info) return undefined;
    if (info.customTitle) return info.customTitle;
    return info.summary && info.summary.trim() !== info.firstPrompt?.trim() ? info.summary : undefined;
  }

  /** El SDK ejecuta los comandos escritos en el prompt ("/compact"); aquí solo se listan. */
  commands(projectDir: string): SlashCommand[] {
    return scanCommands(claudeSources(projectDir));
  }

  start(spec: RuntimeStartSpec, cb: RuntimeCallbacks): AgentSession {
    const input = new InputQueue<SDKUserMessage>();
    const mapper = new SdkEventMapper();
    const commands = new CommandEventMapper();
    const crew = new CrewEventMapper();
    const q = query({ prompt: input, options: this.buildOptions(spec, this.permissionBridge(cb)) });
    // El catálogo de modelos de la cuenta (con sus niveles de esfuerzo) para el selector de la app.
    if (cb.onModels) {
      q.supportedModels().then(
        (models) => cb.onModels?.(models.map((m) => ({ value: m.value, displayName: m.displayName, efforts: m.supportsEffort ? (m.supportedEffortLevels ?? []) : [] }))),
        () => {},
      );
    }
    // La lista viva manda: incluye skills y comandos de plugins que aparecen al vuelo (commands_changed).
    // Se espera al init para ocultar los comandos que solo funcionan en una terminal.
    let terminal = new Set<string>();
    let skills = new Set<string>();
    const publish = (commands: { name: string; description: string; builtin?: boolean }[]) =>
      cb.onCommands?.(claudeCommandList(commands.filter((c) => !terminal.has(c.name)), spec.projectDir, undefined, skills));

    void (async () => {
      let exitError: string | undefined;
      try {
        for await (const message of q) {
          if (message.type === "system" && message.subtype === "init") {
            terminal = new Set(message.terminal_slash_commands ?? []);
            skills = new Set(message.skills ?? []);
            q.supportedCommands().then(publish, () => {});
          }
          if (message.type === "system" && message.subtype === "commands_changed") publish(message.commands);
          const command = commands.map(message);
          if (command) cb.onCommand?.(
            command,
            async () => {
              // ponytail: el SDK 0.3.330 lo implementa (control `get_task_output`) pero no lo declara en Query.
              const r = await (q as unknown as CommandOutputReader).getTaskOutput(command.commandId);
              return { output: r.output, truncated: r.truncated };
            },
            () => q.stopTask(command.commandId),
          );
          for (const event of crew.map(message)) cb.onCrew?.(event);
          for (const item of mapper.map(message)) {
            if (item.type === "event") cb.onEvent(item.event);
            else if (item.type === "runtime_session_id") cb.onRuntimeSessionId(item.id);
            else if (item.type === "connectors") cb.onConnectors?.(item.connectors);
            else cb.onQuota(item.quota);
          }
        }
      } catch (err) {
        exitError = err instanceof Error ? err.message : String(err);
      }
      // Fuera del try: si onExit falla, no se confunde con un error del runtime ni se llama dos veces.
      cb.onExit(exitError);
    })();

    return {
      send(text, mode, attachments) {
        mapper.markTurnStarted();
        input.push({
          type: "user",
          message: { role: "user", content: claudeContent(text, attachments ?? []) },
          parent_tool_use_id: null,
          priority: mode === "queue" ? "later" : "next",
        });
      },
      async interrupt() {
        mapper.markInterrupted();
        await q.interrupt();
      },
      stop() {
        if (!input.isClosed) input.close();
        q.close();
      },
      async configure(settings) {
        if (settings.model && settings.model !== "default") await q.setModel(settings.model);
        // null vuelve al esfuerzo por defecto del modelo.
        await q.applyFlagSettings({ effortLevel: claudeEffort(settings.effort) ?? null });
        await q.setPermissionMode(settings.permissionMode);
      },
      commands: () => q.supportedCommands().then((list) => claudeCommandList(list.filter((c) => !terminal.has(c.name)), spec.projectDir, undefined, skills)),
    };
  }

  private buildOptions(spec: RuntimeStartSpec, canUseTool: CanUseTool): Options {
    return buildClaudeOptions(spec, this.opts, canUseTool);
  }

  /** Conecta canUseTool del SDK con RuntimeCallbacks.askPermission. */
  private permissionBridge(cb: RuntimeCallbacks): CanUseTool {
    return async (toolName, input, options) => {
      // Las preguntas no son un permiso: se contestan con un formulario y vuelven en updatedInput.
      const draft = toolName === ASK_USER_QUESTION && cb.askQuestions ? askDraft(input, options.toolUseID) : null;
      if (draft && cb.askQuestions) {
        const answers = await cb.askQuestions(draft, options.signal);
        if (!answers) return { behavior: "deny", message: "The user didn't answer the questions (they expired)." };
        return { behavior: "allow", updatedInput: askUpdatedInput(input, answers) };
      }
      const suggestions: PermissionUpdate[] = options.suggestions ?? [];
      const answer = await cb.askPermission(
        {
          requestId: options.requestId,
          toolName,
          input,
          displayName: (options as { displayName?: string }).displayName,
          description: (options as { description?: string }).description,
          blockedPath: options.blockedPath,
          decisionReason: options.decisionReason,
          defaultToNo: options.defaultToNo,
          canRemember: suggestions.length > 0 && !options.suppressAlwaysAllowRule,
        },
        options.signal,
      );
      if (answer.behavior === "deny") return { behavior: "deny", message: answer.message };
      const updated = answer.updatedInput ? { updatedInput: answer.updatedInput } : {};
      return answer.remember && suggestions.length ? { behavior: "allow", updatedPermissions: suggestions, ...updated } : { behavior: "allow", ...updated };
    };
  }
}

/** Arma las opciones del Agent SDK para una sesión (persona o suelta, con resume/fork opcional). */
export function buildClaudeOptions(spec: RuntimeStartSpec, opts: ClaudeRuntimeOptions, canUseTool: CanUseTool): Options {
  const { persona, settings } = spec;
  const hubTools = spec.hubTools ?? [];
  const external = spec.mcpServers ?? {};
  const mcpServers = {
    ...Object.fromEntries(Object.entries(external).map(([name, m]) => [name, { type: "stdio" as const, ...m }])),
    ...(hubTools.length ? { [HUB_MCP]: hubMcpServer(hubTools) } : {}),
  };
  const allowedTools = [...persona.tools.allow, ...hubTools.map((t) => `mcp__${HUB_MCP}__${t.name}`), ...Object.keys(external).map((n) => `mcp__${n}`)];
  const disallowedTools = [...persona.tools.deny, ...(spec.extraDeniedTools ?? [])];
  return {
    model: settings.model && settings.model !== "default" ? settings.model : undefined,
    effort: claudeEffort(settings.effort),
    permissionMode: settings.permissionMode,
    maxTurns: persona.maxTurns,
    // Las herramientas del hub son nuestras: no piden permiso.
    allowedTools: persona.loose && !allowedTools.length ? undefined : allowedTools,
    disallowedTools: persona.loose && !disallowedTools.length ? undefined : disallowedTools,
    mcpServers: Object.keys(mcpServers).length ? mcpServers : undefined,
    cwd: spec.projectDir,
    additionalDirectories: persona.memoryDir ? [persona.memoryDir] : undefined,
    systemPrompt: spec.systemPromptAppend
      ? { type: "preset", preset: "claude_code", append: spec.systemPromptAppend, excludeDynamicSections: true }
      : { type: "preset", preset: "claude_code" },
    pathToClaudeCodeExecutable: opts.executable,
    settingSources: persona.loose ? ["user", "project", "local"] : opts.settingSources,
    includePartialMessages: true,
    resume: spec.resumeId,
    forkSession: spec.fork ? true : undefined,
    canUseTool,
    // Un comando que borra o descarta trabajo pasa siempre por la tarjeta, aunque el rol tenga Bash permitido (blast radius).
    hooks: { PreToolUse: [{ matcher: "Bash", hooks: [askIfDestructive] }] },
  };
}

const askIfDestructive: HookCallback = async (input) => {
  const i = input as { cwd?: string; tool_input?: { command?: unknown } };
  if (!destructiveParts(String(i.tool_input?.command ?? ""), i.cwd ?? ".").length) return { continue: true };
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: "Destructive command: Potion shows what it would lose first." } };
};

/** Expone las HubTool como servidor MCP en proceso. Siempre cargadas: no se esconden tras la búsqueda de herramientas. */
function hubMcpServer(tools: HubTool[]) {
  return createSdkMcpServer({
    name: HUB_MCP,
    version: "1.0.0",
    tools: tools.map((t) =>
      tool(
        t.name,
        t.description,
        t.input,
        async (args, extra) => {
          const r = await t.run(args as Record<string, unknown>, toolCall(extra));
          return { content: [{ type: "text" as const, text: r.text }], isError: r.isError };
        },
        { alwaysLoad: true },
      ),
    ),
  });
}

/** Claude Code manda el id del tool_use en `_meta` de la llamada MCP; la señal es la cancelación de MCP. */
function toolCall(extra: unknown): HubToolCall {
  const e = (extra ?? {}) as { signal?: AbortSignal; _meta?: Record<string, unknown> };
  const id = e._meta?.["claudecode/toolUseId"];
  return { signal: e.signal, toolUseId: typeof id === "string" ? id : undefined };
}

/** "none" y "minimal" son variantes de opencode: Claude no las tiene y usa el esfuerzo por defecto del modelo. */
function claudeEffort(e: SessionSettings["effort"]) {
  return e === "none" || e === "minimal" || e === null ? undefined : e;
}
