import { DEBATE_HUMAN_ID, type Debate, type DebateEnd, type DebateTurn } from "../protocol/debate.ts";

// Reglas del debate, puras: a quién le toca y si se cierra. El servicio solo las aplica.

export const PASS = "[PASS]";
export const CLOSE = "[CLOSE]";

/** true si el turno es una intervención humana (steer), no de una persona del grupo. */
export function isHumanTurn(t: Pick<DebateTurn, "personaId">): boolean {
  return t.personaId === DEBATE_HUMAN_ID;
}

/** Cuenta solo los turnos de las personas (las intervenciones humanas no consumen maxTurns ni hueco de ronda). */
export function countPersonaTurns(turns: DebateTurn[]): number {
  let n = 0;
  for (const t of turns) if (!isHumanTurn(t)) n++;
  return n;
}

/** Quién abre la ronda [round]: rota, para que no abra siempre el mismo. */
export function starterOf(personaIds: string[], round: number): string {
  return personaIds[round % personaIds.length]!;
}

/** Orden de la ronda: empieza quien la abre y sigue el orden del grupo. */
export function roundOrder(personaIds: string[], round: number): string[] {
  const s = round % personaIds.length;
  return [...personaIds.slice(s), ...personaIds.slice(0, s)];
}

/** Lo que significa una respuesta: [PASS] (sola o al final) es pasar; [CLOSE] lo cierra si es el coordinador. */
export function readTurn(raw: string, canClose: boolean): { text: string; passed: boolean; close: boolean } {
  const close = canClose && raw.includes(CLOSE);
  const text = raw.replaceAll(PASS, "").replaceAll(CLOSE, "").trim();
  return { text, passed: raw.includes(PASS) || text === "", close };
}

export type Step = { kind: "next"; speaking: string; round: number } | { kind: "end"; endedBy: DebateEnd };

/**
 * Tras un turno: sigue el siguiente o se cierra. Orden de las reglas: el coordinador lo cierra; al acabar
 * una ronda, si todos menos quien la abrió pasaron (o pasaron todos), se cierra; y si no, el tope de turnos.
 * Las intervenciones humanas no consumen turno ni sitio en la ronda.
 */
export function afterTurn(d: Pick<Debate, "personaIds" | "maxTurns" | "round" | "turns">, coordinatorClosed: boolean): Step {
  if (coordinatorClosed) return { kind: "end", endedBy: "coordinator" };
  const order = roundOrder(d.personaIds, d.round);
  const personaTurns = d.turns.filter((t) => !isHumanTurn(t));
  const thisRound = personaTurns.filter((t) => t.round === d.round);
  if (thisRound.length >= order.length) {
    const end = roundEnd(order, thisRound);
    if (end) return { kind: "end", endedBy: end };
    if (personaTurns.length >= d.maxTurns) return { kind: "end", endedBy: "max_turns" };
    return { kind: "next", speaking: starterOf(d.personaIds, d.round + 1), round: d.round + 1 };
  }
  if (personaTurns.length >= d.maxTurns) return { kind: "end", endedBy: "max_turns" };
  return { kind: "next", speaking: order[thisRound.length]!, round: d.round };
}

/** Al reabrir un debate cerrado: si la ronda actual ya tuvo turnos de personas, empieza una ronda nueva. */
export function reopenRound(d: Pick<Debate, "round" | "turns">): number {
  return d.turns.some((t) => !isHumanTurn(t) && t.round === d.round) ? d.round + 1 : d.round;
}

/** Una ronda completa cierra el debate si nadie más que quien la abrió tuvo algo que decir. */
function roundEnd(order: string[], turns: DebateTurn[]): DebateEnd | null {
  const [starter, ...others] = order;
  const passed = (id: string) => turns.find((t) => t.personaId === id)?.passed ?? false;
  if (!others.every(passed)) return null;
  return passed(starter!) ? "all_passed" : "others_passed";
}
