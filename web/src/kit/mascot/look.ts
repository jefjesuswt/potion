// Cómo se ve una persona (PersonaLooks en app/ui …/persona/PersonaLook.kt):
// forma y sombrero por rol, color de persona.yaml (con los nombres genéricos
// antiguos traducidos a la paleta) y estrella para el coordinador.
import type { Hat } from "./outfit.ts";
import type { MascotState } from "./Mascot.tsx";

export interface PersonaLike {
  id: string;
  role?: string;
  color?: string;
  shape?: string;
}
export interface PersonaLook {
  shape: string;
  color: string;
  primary: boolean;
  hat: Hat;
}

const LEGACY: Record<string, string> = {
  purple: "violet", red: "berry", amber: "honey", yellow: "honey", blue: "azure",
  pink: "orchid", green: "moss", orange: "ember", gray: "slate", grey: "slate", black: "ink",
};
const SHAPE_BY_ROLE: Record<string, string> = { coordinador: "flask", worker: "circle", verificador: "triangle", revisor: "hexagon" };
const HAT_BY_ROLE: Record<string, Hat> = { coordinador: "captain", worker: "hardhat", verificador: "detective", revisor: "gradcap" };
const FALLBACK = ["teal", "azure", "violet", "orchid", "moss", "ember", "honey", "berry"];

/** String.hashCode de Kotlin/JVM, para que el color de reserva sea el mismo que en Compose. */
function jvmHash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

export function personaLook(p: PersonaLike | null | undefined): PersonaLook {
  if (!p) return { shape: "circle", color: "slate", primary: false, hat: "none" };
  const role = p.role ?? "";
  const color = p.color ? (LEGACY[p.color] ?? p.color) : FALLBACK[(jvmHash(p.id) & 0x7fffffff) % FALLBACK.length]!;
  return { shape: p.shape ?? SHAPE_BY_ROLE[role] ?? "circle", color, primary: role === "coordinador", hat: HAT_BY_ROLE[role] ?? "none" };
}

const ROLE_LABEL: Record<string, string> = { coordinador: "Coordinator", worker: "Worker", verificador: "Verifier", revisor: "Reviewer" };

/** El rol en palabras (roleLabel de Compose): «Worker», «Verifier»; uno propio, tal cual. */
export function roleLabel(role: string): string {
  return ROLE_LABEL[role] ?? role;
}

/** En una lista de sesiones, las que no hacen nada miran su chat; las demás enseñan su estado. */
export function listMascot(state: string | undefined): MascotState {
  switch (state) {
    case "starting":
      return "starting";
    case "running":
      return "running";
    case "waiting_permission":
      return "waiting_permission";
    case "error":
      return "error";
    default:
      return "reading";
  }
}
