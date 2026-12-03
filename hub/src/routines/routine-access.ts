import type { RoutineAccess } from "../protocol/index.ts";
import type { PermissionAnswer, PermissionAsk } from "../runtime/agent-runtime.ts";

/** Herramientas que solo leen: una rutina las usa sin preguntar. */
const READ_TOOLS = new Set(["Read", "Grep", "Glob", "LS", "NotebookRead", "TodoWrite", "TodoRead"]);
const EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const WEB_TOOLS = new Set(["WebFetch", "WebSearch"]);
const SHELL_TOOLS = new Set(["Bash", "BashOutput"]);

/** Caracteres que encadenan, sustituyen o redirigen órdenes. Con cualquiera de ellos, el comando no cuenta como permitido. */
const SHELL_META = /[\n\r;&|`$<>()\\]/;

/**
 * ¿Está `command` permitido por la lista? Vale la orden exacta o seguida de argumentos (`git log` permite
 * `git log --oneline`), nunca encadenada ni con redirecciones.
 */
export function commandAllowed(command: string, allowed: string[]): boolean {
  const cmd = command.trim();
  if (!cmd || SHELL_META.test(cmd)) return false;
  return allowed.some((a) => {
    const entry = a.trim();
    return entry.length > 0 && (cmd === entry || cmd.startsWith(`${entry} `));
  });
}

/**
 * Respuesta automática a una petición de permiso de una corrida sin nadie delante (docs/features/rutinas.md).
 * Leer, siempre; editar y la web, según la rutina; comandos, solo los de su lista. El resto se rechaza con el motivo,
 * para que el agente siga sin eso y lo diga en su resumen.
 */
export function routineAnswer(routineName: string, access: RoutineAccess, ask: PermissionAsk): PermissionAnswer {
  const tool = ask.toolName;
  const deny = (what: string): PermissionAnswer => ({
    behavior: "deny",
    message: `Routine «${routineName}» runs unattended and isn't allowed to ${what}. Carry on without it and say so in your summary.`,
  });
  if (READ_TOOLS.has(tool)) return { behavior: "allow" };
  if (EDIT_TOOLS.has(tool)) return access.edits ? { behavior: "allow" } : deny("edit files");
  if (WEB_TOOLS.has(tool)) return access.web ? { behavior: "allow" } : deny("use the web");
  if (SHELL_TOOLS.has(tool)) {
    const input = (ask.input ?? {}) as Record<string, unknown>;
    const command = typeof input.command === "string" ? input.command : "";
    if (tool === "BashOutput" || commandAllowed(command, access.commands)) return { behavior: "allow" };
    return deny(`run \`${command.slice(0, 80)}\` (only these commands are allowed: ${access.commands.join(", ") || "none"})`);
  }
  return deny(`use ${tool}`);
}
