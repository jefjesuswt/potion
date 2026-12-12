import type { SlashCommand, TurnOrigin, TurnSource } from "../protocol/index.ts";
import { withContextLine } from "../protocol/turn-origin.ts";
import type { AgentRuntime } from "../runtime/agent-runtime.ts";
import type { RuntimeRegistry } from "../runtime/runtime-registry.ts";
import { parseSlash } from "../runtime/slash-commands.ts";
import type { SessionRecord } from "../store/session-repository.ts";
import type { LiveSession } from "./live-session.ts";
import { SessionError } from "./session-error.ts";

/**
 * El texto que recibe el runtime y, si era un comando, su nombre (para el historial).
 * Un comando de barra va tal cual (`/compact`), sin la línea `[desde: …]`: si la llevara
 * delante, el runtime lo leería como texto normal. Un comando que el runtime no conoce se
 * rechaza aquí, antes de guardarlo en el chat.
 */
export type Outbound = { text: string; command?: string };

export function outboundText(
  record: Pick<SessionRecord, "runtime" | "projectDir">,
  runtime: AgentRuntime | undefined,
  text: string,
  origin: TurnOrigin | undefined,
  source: TurnSource | undefined,
  liveCommands: SlashCommand[],
  live: boolean,
): Outbound {
  const command = parseSlash(text);
  if (!command) return { text: withContextLine(text, origin, source) };
  const hasLiveList = live && liveCommands.length > 0;
  const supported = hasLiveList ? liveCommands : (runtime?.commands?.(record.projectDir) ?? []);
  if (supported.some((c) => c.name === command.name)) return { text: text.trim(), command: command.name };
  // Con argumentos y un nombre que no es comando, es prosa («/tmp es una carpeta»): va como mensaje normal.
  if (command.args) return { text: withContextLine(text, origin, source) };
  // Claude tiene una lista distinta en cada versión: si aún no hay lista viva, la decide el SDK, no un catálogo viejo.
  if (record.runtime === "claude" && !hasLiveList) return { text: text.trim(), command: command.name };
  throw new SessionError("invalid", `The ${record.runtime} runtime doesn't support /${command.name} here. Type / to see the commands it has.`);
}

/** El nombre de comando que se guardará en el historial (solo si el runtime lo conoce). */
export function markedCommand(record: Pick<SessionRecord, "runtime" | "projectDir">, runtime: AgentRuntime | undefined, text: string): string | undefined {
  const command = parseSlash(text);
  if (!command) return undefined;
  return runtime?.commands?.(record.projectDir)?.some((c) => c.name === command.name) ? command.name : undefined;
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
