import { z } from "zod";
import { ClientMessages, MEMORY_MAX, USER_MAX, type PersonaProfile } from "../../protocol/index.ts";
import type { Dispatch, ToolDef } from "../hub-toolset.ts";

/** Herramientas MCP de memoria (MEMORY.md, USER.md) y perfiles de personas. */
export function memoryTools(dispatch: Dispatch): ToolDef[] {
  return [
    {
      name: "memory_write",
      description: `Reescribe entera tu memoria (MEMORY.md), máximo ${MEMORY_MAX} caracteres: si no cabe, borra o resume lo menos útil.`,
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
      input: { content: z.string() },
      run: async (a, _h, ctx) => {
        await dispatch("user.save", { text: a.content }, ctx);
        return { ok: true, chars: (a.content as string).length, max: USER_MAX };
      },
    },
    {
      name: "persona_get",
      description: "Perfil completo de una persona (también tú): persona.yaml, personalidad (soul) y memoria.",
      input: ClientMessages["persona.get"].shape,
      run: (a, _h, ctx) => dispatch("persona.get", a, ctx),
    },
    {
      name: "persona_save",
      description:
        "Crea (create: true) o reescribe una persona, también tú: rol, runtime, modelo, herramientas permitidas y negadas, personalidad (soul) y memoria. Lee antes su perfil con persona_get y cambia solo lo necesario.",
      input: ClientMessages["persona.save"].shape,
      run: (a, _h, ctx) => dispatch("persona.save", a, ctx),
    },
  ];
}
