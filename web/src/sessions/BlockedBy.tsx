// Chip de dependencia (ciclo-de-vida 8/9/13): qué espera a qué y por qué no
// arranca. Presentacional: recibe títulos ya resueltos (o ids si falta la
// tarjeta). Lo reutiliza el detalle de tarjeta de 1.4.
import type { ReactElement } from "react";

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

/** Negación al salir de Ready sin dependencias cumplidas (card_needs_deps). */
export function NeedsDeps({ ids }: { ids: string[] }): ReactElement {
  return (
    <p data-testid="card_needs_deps">
      Waiting on {ids.map((id) => id.slice(0, 8)).join(", ")}…
    </p>
  );
}

/** Sin hueco de runtime al arrancar solo (card_queued_note). */
export function QueuedNote({ runtime }: { runtime: string }): ReactElement {
  return <p data-testid="card_queued_note">Waiting for a {runtime} slot</p>;
}

/** Sin revisor disponible al entrar en review (review_no_reviewer_note). */
export function NoReviewerNote(): ReactElement {
  return <p data-testid="review_no_reviewer_note">No reviewer available; the card waits in review</p>;
}
