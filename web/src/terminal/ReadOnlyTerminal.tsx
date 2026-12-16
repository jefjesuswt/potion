// Salida de un comando que no es nuestro (ReadOnlyTerminal.kt): la pinta como
// una terminal (colores, \r de las barras de progreso), sin teclado.
import { useEffect, useRef, type ReactElement } from "react";
import "./terminal.css";
import { Button } from "../kit/Button.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { useXterm } from "./useXterm.ts";

export function ReadOnlyTerminal({ text, label }: { text: string; label: string }): ReactElement {
  const { host, term, failed, retry } = useXterm(true);
  const shown = useRef("");
  useEffect(() => {
    if (!term) return;
    return () => void (shown.current = "");
  }, [term]);
  useEffect(() => {
    if (!term || text === shown.current) return;
    if (shown.current && text.startsWith(shown.current)) {
      term.write(text.slice(shown.current.length));
    } else {
      // El hub solo da el final: al correrse la ventana hay que repintar sin mover a quien está leyendo arriba.
      const { viewportY, baseY } = term.buffer.active;
      term.reset();
      term.write(text, () => viewportY < baseY && term.scrollToLine(viewportY));
    }
    shown.current = text;
  }, [term, text]);
  if (failed) {
    return (
      <div className="panel-error">
        <EmptyHint text="Couldn't load the terminal." />
        <Button variant="secondary" onClick={retry}>Retry</Button>
      </div>
    );
  }
  return <div className="term term--readonly"><div ref={host} className="term__host" role="region" aria-label={label} /></div>;
}
