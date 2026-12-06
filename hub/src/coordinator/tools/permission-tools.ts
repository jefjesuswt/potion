import { z } from "zod";
import type { PermissionBroker } from "../../permissions/permission-broker.ts";
import { PermissionMode, type PersonaProfile } from "../../protocol/index.ts";
import { labelOf, rulesOf, stateOf, withState, type RuleState } from "../../personas/tool-rules.ts";
import type { Dispatch, ToolDef } from "../hub-toolset.ts";

const Input = {
  personaId: z.string().min(1).describe("La persona a la que cambiar los permisos (no puede ser la tuya)."),
  changes: z
    .array(z.object({
      rule: z.string().min(1).describe("Id de una regla habitual (read, edit, bash, git_read, git_commit, git_push, git_force, rm_rf, web) o una regla propia como Bash(npm test)."),
      state: z.enum(["allow", "ask", "deny"]),
    }))
    .max(20)
    .default([]),
  permissionMode: PermissionMode.optional().describe("Modo de permisos nuevo, si el usuario lo pidió."),
  reason: z.string().max(200).optional().describe("Por qué, en una frase (lo pidió el usuario…)."),
};

/**
 * `persona_permissions` (docs/features/permisos-persona.md): cambiar herramientas o el modo de permisos de otra
 * persona. Solo cuando el usuario lo pide por chat, y siempre con su confirmación en una tarjeta del chat.
 */
export function permissionTools(dispatch: Dispatch, permissions: Pick<PermissionBroker, "request">, newId: () => string): ToolDef[] {
  return [
    {
      name: "persona_permissions",
      description:
        "Cambia las herramientas permitidas o denegadas (o el modo de permisos) de otra persona. Úsala solo cuando el usuario te lo pida explícitamente en el chat. El usuario lo confirma en una tarjeta; si la rechaza, no cambia nada. No puedes cambiar tus propios permisos.",
      group: "equipo",
      hint: "permisos",
      input: Input,
      run: async (a, host, ctx, call) => {
        const p = z.object(Input).parse(a);
        if (p.personaId === host.personaId) return { applied: false, error: "You can't change your own permissions: ask the user to do it." };
        const get = async () => (await dispatch("persona.get", { personaId: p.personaId }, ctx)) as PersonaProfile;
        const profile = await get();
        const lines = applyChanges(profile.tools, p.changes).lines;
        if (p.permissionMode && p.permissionMode !== profile.permissionMode) lines.push(`Permission mode: ${profile.permissionMode} → ${p.permissionMode}`);
        if (!lines.length) return { applied: false, error: "Nothing would change." };

        const description = [`Change ${profile.name}'s permissions:`, ...lines.map((l) => `• ${l}`), ...(p.reason ? [`Why: ${p.reason}`] : [])].join("\n");
        const grants = p.changes.some((c) => c.state === "allow") || p.permissionMode !== undefined;
        const answer = await permissions.request(host.sessionId, host.personaId, {
          requestId: newId(),
          toolName: "persona_permissions",
          displayName: `change ${profile.name}'s permissions`,
          description,
          input: a,
          canRemember: false,
          defaultToNo: grants,
        }, call?.signal ?? new AbortController().signal);
        if (answer.behavior !== "allow") return { applied: false, error: "The user said no. Nothing changed." };
        // Sobre el perfil de ahora, no el de antes de la tarjeta: otra tarjeta o el editor pudieron cambiarlo mientras.
        const fresh = await get();
        const { tools } = applyChanges(fresh.tools, p.changes);
        await dispatch("persona.save", { profile: { ...fresh, tools, ...(p.permissionMode ? { permissionMode: p.permissionMode } : {}) }, create: false }, ctx);
        return { applied: true, changes: lines };
      },
    },
  ];
}

/** Aplica los cambios a unas reglas; devuelve las reglas nuevas y una línea legible por cambio real. */
function applyChanges(tools: PersonaProfile["tools"], changes: { rule: string; state: RuleState }[]): { tools: PersonaProfile["tools"]; lines: string[] } {
  const lines: string[] = [];
  for (const { rule, state } of changes) {
    const rules = rulesOf(rule);
    const before = stateOf(tools, rules);
    if (before === state) continue;
    tools = withState(tools, rules, state);
    lines.push(`${labelOf(rule)}: ${before} → ${state}`);
  }
  return { tools, lines };
}
