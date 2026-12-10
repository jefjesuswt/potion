// Chip de dependencia (ciclo-de-vida 8/9/13): qué espera a qué y por qué no
// arranca. Presentacional: recibe títulos ya resueltos (o ids si falta la
// tarjeta). Lo reutiliza el detalle de tarjeta de 1.4.
import type { ReactElement } from "react";
import type { CardRef } from "./types.ts";

/** Tarjeta cuyo owner es esta sesión (para el chip de dependencia). */
export function ownerCard(cards: CardRef[], sessionId: string): CardRef | null {
  return cards.find((c) => c.ownerSessionId === sessionId) ?? null;
}

/** Títulos de `after` aún sin cumplir (done/verified valen, ciclo-de-vida 11). */
export function pendingDeps(card: CardRef, byId: Map<string, CardRef>): { titles: string[]; missing: string[] } {
  const titles: string[] = [];
  const missing: string[] = [];
  for (const id of card.after ?? []) {
    const dep = byId.get(id);
    if (!dep) {
      missing.push(id);
      continue;
    }
    if (dep.status !== "done" && dep.status !== "verified") titles.push(dep.title);
  }
  return { titles, missing };
}

export function BlockedBy({
  waitingOn,
  unresolved,
  cycle = false,
}: {
  /** Títulos de las tarjetas que bloquean, en orden. */
  waitingOn: string[];
  /** Ids sin tarjeta conocida (hub viejo o tarjeta borrada). */
  unresolved?: string[];
  /** El after cerraría un ciclo (card_after_cycle). */
  cycle?: boolean;
}): ReactElement | null {
  if (cycle) {
    return (
      <p data-testid="card_after_cycle">
        Dependencies can&apos;t include this card: it would close a cycle
      </p>
    );
  }
  if (waitingOn.length === 0 && (!unresolved || unresolved.length === 0)) return null;
  const titles = [...waitingOn, ...(unresolved ?? []).map((id) => id.slice(0, 8))];
  return (
    <p data-testid="card_blocked_by">
      Waiting for {titles.join(", ")}
    </p>
  );
}

/** Negación al salir de Ready (`card_needs_deps`), arranque sin hueco
 * (`card_queued_note`) y revisión sin revisor (`review_no_reviewer_note`):
 * los enseña el detalle de tarjeta (1.4), no las sesiones. */
