import {
  query,
  type CanUseTool,
  type Options,
  type PermissionUpdate,
  type SDKUserMessage,
  type SettingSource,
} from "@anthropic-ai/claude-agent-sdk";
import { InputQueue } from "../../shared/input-queue.ts";
import type { AgentRuntime, AgentSession, RuntimeCallbacks, RuntimeStartSpec } from "../agent-runtime.ts";
import { SdkEventMapper } from "./sdk-event-mapper.ts";

export type ClaudeRuntimeOptions = {
  /** Binario oficial de Claude Code ya instalado y con sesión iniciada. */
  executable: string;
  settingSources: SettingSource[];
};

/** Adaptador de AgentRuntime sobre el Agent SDK oficial (ver docs/decisions/0001). */
export class ClaudeRuntime implements AgentRuntime {
  constructor(private readonly opts: ClaudeRuntimeOptions) {}

  start(spec: RuntimeStartSpec, cb: RuntimeCallbacks): AgentSession {
    const input = new InputQueue<SDKUserMessage>();
    const mapper = new SdkEventMapper();
    const q = query({ prompt: input, options: this.buildOptions(spec, this.permissionBridge(cb)) });

    void (async () => {
      let exitError: string | undefined;
      try {
        for await (const message of q) {
          for (const item of mapper.map(message)) {
            if (item.type === "event") cb.onEvent(item.event);
            else if (item.type === "runtime_session_id") cb.onRuntimeSessionId(item.id);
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
      send(text, mode) {
        input.push({
          type: "user",
          message: { role: "user", content: text },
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
    };
  }

  private buildOptions(spec: RuntimeStartSpec, canUseTool: CanUseTool): Options {
    const { persona } = spec;
    return {
      model: persona.model,
      effort: persona.effort,
      permissionMode: persona.permissionMode,
      maxTurns: persona.maxTurns,
      allowedTools: persona.tools.allow,
      disallowedTools: persona.tools.deny,
      cwd: spec.projectDir,
      additionalDirectories: [persona.memoryDir],
      systemPrompt: { type: "preset", preset: "claude_code", append: spec.systemPromptAppend, excludeDynamicSections: true },
      pathToClaudeCodeExecutable: this.opts.executable,
      settingSources: this.opts.settingSources,
      includePartialMessages: true,
      resume: spec.resumeId,
      canUseTool,
    };
  }

  /** Conecta canUseTool del SDK con RuntimeCallbacks.askPermission. */
  private permissionBridge(cb: RuntimeCallbacks): CanUseTool {
    return async (toolName, input, options) => {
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
      return answer.remember && suggestions.length ? { behavior: "allow", updatedPermissions: suggestions } : { behavior: "allow" };
    };
  }
}
