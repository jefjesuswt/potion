// Ayudas de accesibilidad del kit: activación por teclado para los
// elementos clicables hechos con <div> (Card, ListRow).
import type { KeyboardEvent, MouseEvent } from "react";

/** Enter o Espacio sobre un clicable dispara onClick (Espacio sin scroll). */
export function clickOnKey<E extends Element>(
  e: KeyboardEvent<E>,
  onClick: ((e: MouseEvent<E, globalThis.MouseEvent>) => void) | undefined,
): void {
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  onClick?.(e as unknown as MouseEvent<E, globalThis.MouseEvent>);
}
