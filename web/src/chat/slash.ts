// Slash commands inside any message: pure detection, filtering and insertion.
// A slash triggers only at the start of the text or after whitespace, so URLs
// (`http://…`) and paths (`a/b`) never open the menu.
import type { SlashCommand } from "./chatTypes.ts";

export type { SlashCommand };

export type SlashSource = SlashCommand["source"];

export interface SlashTrigger {
  /** Index of the `/` token. */
  start: number;
  /** End of the token under the caret (exclusive). */
  end: number;
  /** Text after the slash up to the caret. */
  query: string;
  /** True when the slash token starts the message (it may carry arguments after). */
  leading: boolean;
}

const QUERY = /^[\w:.-]*$/;
const TOKEN_CHAR = /[\w:.-]/;

export function slashTrigger(text: string, caret: number): SlashTrigger | null {
  const at = Math.max(0, Math.min(caret, text.length));
  const before = text.slice(0, at);
  let start = before.length;
  while (start > 0 && !/\s/.test(before[start - 1]!)) start--;
  const token = before.slice(start);
  if (!token.startsWith("/")) return null;
  const query = token.slice(1);
  if (!QUERY.test(query)) return null;
  let end = at;
  while (end < text.length && TOKEN_CHAR.test(text[end]!)) end++;
  const leading = before.slice(0, start).trim() === "";
  return { start, end, query, leading };
}

export function filterSlashCommands(
  commands: readonly SlashCommand[],
  trigger: SlashTrigger,
  opts: { inline?: boolean } = {},
): SlashCommand[] {
  // Mid-message commands need a runtime that expands them in the prompt (Claude).
  if (!trigger.leading && opts.inline === false) return [];
  const q = trigger.query.toLowerCase();
  return commands.filter(
    (c) => (trigger.leading || c.source !== "builtin") && c.name.toLowerCase().includes(q),
  );
}

/** Replaces the slash token with `/<name>` and leaves the caret ready for arguments. */
export function applySlashSelection(
  text: string,
  trigger: SlashTrigger,
  name: string,
): { text: string; caret: number } {
  const suffix = text.slice(trigger.end);
  const suffixHasSpace = suffix.length > 0 && /^\s/.test(suffix);
  // Only add a trailing space at the end; keep glued punctuation after the token.
  const inserted = `/${name}${suffix.length === 0 ? " " : ""}`;
  return {
    text: `${text.slice(0, trigger.start)}${inserted}${suffix}`,
    caret: trigger.start + inserted.length + (suffixHasSpace ? 1 : 0),
  };
}

/** True while the slash menu still needs the command list before Enter can decide. */
export function slashPending(
  trigger: SlashTrigger | null,
  available: readonly SlashCommand[] | null,
  hasLoader: boolean,
): boolean {
  return trigger !== null && available === null && hasLoader;
}

export function commandSourceLabel(source: SlashSource): string {
  switch (source) {
    case "builtin":
      return "Integrated";
    case "skill":
      return "Skill";
    case "plugin":
      return "Plugin";
    case "project":
      return "Project";
    default:
      return "Command";
  }
}
