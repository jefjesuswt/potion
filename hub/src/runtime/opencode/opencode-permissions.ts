/**
 * Las reglas `tools.deny` de una persona (sintaxis de Claude Code) → reglas de permisos de opencode 2.x.
 * Solo el deny: el agente de opencode ya lo permite todo ("*" allow) y `--auto` aprueba lo que preguntaría.
 * Van en el agente que usa la sesión, porque opencode añade las reglas del agente después de las globales
 * y gana la última que coincide.
 */
export type OpencodeRule = { action: string; resource: string; effect: "deny" };

const ACTIONS: Record<string, string> = {
  Bash: "shell",
  Edit: "edit",
  Write: "edit",
  MultiEdit: "edit",
  NotebookEdit: "edit",
  Read: "read",
  Grep: "grep",
  Glob: "glob",
  WebFetch: "webfetch",
  WebSearch: "websearch",
  Task: "subagent",
};

/** `Bash(git push *)` → shell «git push *»; `Edit` → edit «*». Lo que opencode no tiene (mcp__…), fuera. */
export function opencodeRule(rule: string): OpencodeRule | undefined {
  const m = /^(\w+)(?:\((.*)\))?$/.exec(rule.trim());
  const action = m && ACTIONS[m[1]!];
  if (!action) return undefined;
  // `Bash(npm run:*)` es la forma vieja de Claude para «npm run *».
  const resource = (m[2] ?? "*").replace(/:\*$/, " *");
  return { action, resource, effect: "deny" };
}

/** El contenido de OPENCODE_CONFIG_CONTENT para `agent`, o undefined si no hay nada que denegar. */
export function opencodeDenyConfig(deny: string[], agent: string): string | undefined {
  const permissions = deny.map(opencodeRule).filter((r): r is OpencodeRule => Boolean(r));
  return permissions.length ? JSON.stringify({ agents: { [agent]: { permissions } } }) : undefined;
}
