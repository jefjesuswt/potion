import { z } from "zod";
import { ClientMessages, MEMORY_MAX, USER_MAX, type PersonaProfile } from "../../protocol/index.ts";
import type { Dispatch, ToolDef } from "../hub-toolset.ts";
import { sameTools } from "../../personas/tool-rules.ts";

/** Herramientas MCP de memoria (MEMORY.md, USER.md) y perfiles de personas. */
export function memoryTools(dispatch: Dispatch): ToolDef[] {
  return [
    {
      name: "memory_write",
      description: `Reescribe entera tu memoria (MEMORY.md), máximo ${MEMORY_MAX} caracteres: si no cabe, borra o resume lo menos útil.`,
      group: "memoria",
      hint: "tu MEMORY.md",
      input: { content: z.string() },
      run: async (a, host, ctx) => {
        const profile = (await dispatch("persona.get", { personaId: host.personaId }, ctx)) as PersonaProfile;
        await dispatch("persona.save", { profile: { ...profile, memory: a.content }, create: false }, ctx);
        return { ok: true, chars: (a.content as string).length, max: MEMORY_MAX };
      },
    },
    {
      name: "user_profile_write",
      description: `Reescribe entero USER.md, el perfil del usuario que comparte todo el equipo (quién es, preferencias, hábitos), máximo ${USER_MAX} caracteres.`,
      group: "memoria",
      hint: "USER.md",
      input: { content: z.string() },
      run: async (a, _h, ctx) => {
        await dispatch("user.save", { text: a.content }, ctx);
        return { ok: true, chars: (a.content as string).length, max: USER_MAX };
      },
    },
    {
      name: "persona_get",
      description: "Perfil completo de una persona (también tú): persona.yaml, personalidad (soul) y memoria.",
      group: "equipo",
      hint: "lee",
      input: ClientMessages["persona.get"].shape,
      run: (a, _h, ctx) => dispatch("persona.get", a, ctx),
    },
    {
      name: "persona_save",
      description:
        "Crea (create: true) o reescribe una persona, también tú: rol, runtime, modelo, personalidad (soul) y memoria. Lee antes su perfil con persona_get y cambia solo lo necesario. Las herramientas y el modo de permisos no se cambian aquí: eso es persona_permissions, con la confirmación del usuario.",
      group: "equipo",
      hint: "edita",
      input: ClientMessages["persona.save"].shape,
      run: async (a, _h, ctx) => {
        const next = (a as { profile: PersonaProfile; create?: boolean });
        // Un agente no se da permisos a sí mismo ni a otros sin que lo confirme el usuario (docs/features/permisos-persona.md).
        const current = next.create
          ? { tools: { allow: [], deny: [] }, permissionMode: "default", role: next.profile.role }
          : ((await dispatch("persona.get", { personaId: next.profile.id }, ctx)) as PersonaProfile);
        // El rol también da herramientas del hub: no se cambia, ni se crea un coordinador, sin el usuario.
        if (next.profile.role !== current.role || (next.create && next.profile.role === "coordinador")) {
          return { saved: false, error: "Roles can't change here (a role brings its own tools): ask the user to do it in the persona editor." };
        }
        const tools = next.profile.tools ?? { allow: [], deny: [] };
        if (!sameTools(current.tools, { allow: tools.allow ?? [], deny: tools.deny ?? [] }) || current.permissionMode !== (next.profile.permissionMode ?? "default")) {
          return { saved: false, error: "Tools and permission mode can't change here: use persona_permissions, which the user confirms." };
        }
        return dispatch("persona.save", a, ctx);
      },
    },
  ];
}
