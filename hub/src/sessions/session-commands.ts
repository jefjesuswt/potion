import type { SlashCommand, TurnOrigin, TurnSource } from "../protocol/index.ts";
import { withContextLine } from "../protocol/turn-origin.ts";
import type { AgentRuntime } from "../runtime/agent-runtime.ts";
import type { RuntimeRegistry } from "../runtime/runtime-registry.ts";
import { parseSlash } from "../runtime/slash-commands.ts";
import type { SessionRecord } from "../store/session-repository.ts";
import type { LiveSession } from "./live-session.ts";
import { SessionError } from "./session-error.ts";

/**
 * El texto que recibe el runtime. Un comando de barra va tal cual (`/compact`), sin la línea
 * `[desde: …]`: si la llevara delante, el runtime lo leería como texto normal. Un comando que el
 * runtime no conoce se rechaza aquí, antes de guardarlo en el chat.
 */
export function outboundText(
  record: Pick<SessionRecord, "runtime" | "projectDir">,
  runtime: AgentRuntime | undefined,
  text: string,
  origin: TurnOrigin | undefined,
  source: TurnSource | undefined,
  liveCommands: SlashCommand[],
): string {
  const command = parseSlash(text);
  if (!command) return withContextLine(text, origin, source);
  const supported = liveCommands.length ? liveCommands : (runtime?.commands?.(record.projectDir) ?? []);
  if (!supported.some((c) => c.name === command.name)) {
    throw new SessionError("invalid", `The ${record.runtime} runtime doesn't support /${command.name} here. Type / to see the commands it has.`);
  }
  return text.trim();
}

/** Los comandos vivos del SDK si los hay, o los del disco de su runtime. */
export async function commandsOf(
  record: Pick<SessionRecord, "runtime" | "projectDir">,
  live: LiveSession | undefined,
  runtimes: RuntimeRegistry,
): Promise<SlashCommand[]> {
  if (live?.agent.commands) {
    try {
      return await live.agent.commands();
    } catch {
      // El SDK aún no está listo: se cae al escaneo del disco.
    }
  }
  if (live?.commands.length) return live.commands;
  return runtimes.get(record.runtime!)?.commands?.(record.projectDir) ?? [];
}
