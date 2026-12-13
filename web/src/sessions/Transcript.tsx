// Historial de solo lectura con el aire del chat (TranscriptRow de Compose):
// lo que se le pide al agente va en burbuja a la derecha; lo que responde, en
// texto corrido a la izquierda; las notas del sistema, pequeñas y centradas.
// Lo usan la lectura de una suelta y el hilo agente↔agente.
import type { ReactElement, ReactNode } from "react";

export interface TranscriptItem {
  key: string;
  /** user = a la derecha (quien pide); assistant = a la izquierda (quien responde). */
  role: "user" | "assistant" | "system";
  text: string;
  /** Nombre encima del mensaje (hilos entre agentes). */
  author?: string;
  /** Contenido ya pintado (texto rico); si falta, `text` tal cual. */
  body?: ReactNode;
  testid?: string;
}

export function Transcript({ items }: { items: TranscriptItem[] }): ReactElement {
  return (
    <div className="transcript">
      {items.map((m) => (
        <div key={m.key} data-testid={m.testid} data-role={m.role} className={`transcript__msg transcript__msg--${m.role}`}>
          {m.author && <span className="transcript__author">{m.author}</span>}
          <div className="transcript__text">{m.body ?? m.text}</div>
        </div>
      ))}
    </div>
  );
}
