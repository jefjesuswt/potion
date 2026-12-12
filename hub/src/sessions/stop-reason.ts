/** Parada pedida por el propio coordinador (session_stop): no se le avisa de lo que ya ordenó. */
export const COORDINATOR_STOP_REASON = "stopped by coordinator";
export const USER_STOP_REASON = "stopped by user";
export const HUB_STOP_REASON = "hub shut down";
export const HUB_INITIATED_STOP_REASON = "stopped by the hub";
export const PAUSED_STOP_REASON = "paused to free a slot";

/** Lo que dejó el último turno: sirve para distinguir un fin normal de maxTurns. */
export type LastTurn = { outcome: "success" | "error" | "interrupted"; numTurns: number };

/** Un kill del sistema (SIGKILL/OOM/exit 137) deja el mensaje sin respuesta: ahí se relanza. */
export function isKilledExit(error: string | undefined): boolean {
  return Boolean(error && /code 137|\bSIGKILL\b|\bkilled\b|\bOOM\b|out of memory/i.test(error));
}

/** Motivo legible de una salida espontánea del runtime (no pedida por nadie). */
export function exitStopReason(error: string | undefined, lastTurn: LastTurn | undefined, maxTurns: number): string {
  if (error) {
    // 137 = SIGKILL (OOM killer o kill -9); se etiqueta aparte para que el aviso sea útil.
    if (isKilledExit(error)) return `killed (${clip(error)})`;
    return `error: ${clip(error)}`;
  }
  if (lastTurn?.outcome === "error") {
    return maxTurns > 0 && lastTurn.numTurns >= maxTurns ? `max turns reached (${maxTurns})` : "turn failed";
  }
  if (lastTurn?.outcome === "interrupted") return "interrupted";
  return "finished";
}

/** Un aviso al coordinador no necesita el mensaje entero del runtime. */
function clip(text: string): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > 200 ? `${oneLine.slice(0, 197)}...` : oneLine;
}
