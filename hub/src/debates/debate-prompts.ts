import { DEBATE_HUMAN_ID, type Debate, type DebateTurn } from "../protocol/debate.ts";
import { goalPromptBlock } from "./debate-goal.ts";
import { CLOSE, PASS } from "./debate-rules.ts";

export type Member = { id: string; name: string; role: string };

/** Lo que recibe una persona la primera vez que le toca: el grupo, el objetivo, el tema, las reglas y lo dicho. */
export function openingPrompt(d: Debate, me: Member, members: Member[], coordinator: boolean): string {
  const others = members.filter((m) => m.id !== me.id).map((m) => `${m.name} (${m.role})`).join(", ");
  const goalBlock = goalPromptBlock(d.goal);
  const closeRule =
    d.goal.kind === "free"
      ? `- Eres el coordinador: si ya no queda nada que debatir, resume la conclusión y termina con ${CLOSE}.`
      : `- Eres el coordinador: cuando el resultado ya se pueda redactar, resume la conclusión y termina con ${CLOSE}.`;
  return [
    `Estás en un debate en grupo con ${others}. Eres ${me.name}.`,
    goalBlock,
    `## Tema\n${d.topic.trim()}`,
    "## Reglas",
    [
      "- Se habla por rondas, uno cada vez; en cada ronda habla cada uno una vez.",
      "- Cuando te toque, aporta algo nuevo en uno o dos párrafos: responde a lo que dijeron los demás, discrepa si no estás de acuerdo. No repitas lo ya dicho.",
      `- Si no tienes nada nuevo que aportar, responde solo ${PASS}.`,
      "- El debate se cierra cuando, en una ronda, pasan todos menos quien la abrió, o pasan todos.",
      `- Tienes ${d.maxTurns} turnos entre todos.`,
      "- El usuario puede intervenir en cualquier momento para encauzar el debate; ten en cuenta sus indicaciones cuando te toque.",
      coordinator ? closeRule : "",
    ].filter(Boolean).join("\n"),
    "No ejecutes comandos ni cambies archivos: esto es solo conversación.",
    transcript(d.turns, members, "## Lo dicho hasta ahora") || "Abres tú el debate.",
    `Te toca (ronda ${d.round + 1}).`,
  ].filter(Boolean).join("\n\n");
}

/** Las siguientes veces: solo lo que se dijo desde su último turno. */
export function turnPrompt(d: Debate, since: DebateTurn[], members: Member[]): string {
  return [transcript(since, members, "## Desde tu último turno"), `Te toca (ronda ${d.round + 1}). ${PASS} si no tienes nada nuevo.`].filter(Boolean).join("\n\n");
}

export function transcript(turns: DebateTurn[], members: Member[], title: string): string {
  if (!turns.length) return "";
  const name = (id: string) => (id === DEBATE_HUMAN_ID ? "Usuario (intervención)" : (members.find((m) => m.id === id)?.name ?? id));
  return `${title}\n${turns.map((t) => `**${name(t.personaId)}:** ${t.passed ? "(pasa)" : t.text}`).join("\n\n")}`;
}
