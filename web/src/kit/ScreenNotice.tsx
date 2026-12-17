// Aviso con su acción encima de una pantalla en vivo (terminal, navegador).
import type { ReactElement } from "react";
import { Button } from "./Button.tsx";

export function ScreenNotice({ text, action, testid, actionTestid, onAction }: { text: string; action: string; testid: string; actionTestid: string; onAction: () => void }): ReactElement {
  return (
    <div className="kit-screen-notice" role="status" data-testid={testid}>
      <span>{text}</span>
      <Button variant="secondary" testid={actionTestid} onClick={onAction}>{action}</Button>
    </div>
  );
}
