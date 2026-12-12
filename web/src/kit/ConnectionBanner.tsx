// Aviso de estado de conexión (test tags de gpui-shell.md: connection_status,
// retry_now). Con conexión no se muestra nada (estados 2 y 3 del mapa).
// Reutiliza el banner genérico del kit: mismo marcado y mismo estilo.
import type { ReactElement } from "react";
import { ErrorBanner } from "./ErrorBanner.tsx";
import type { ConnectionStatus } from "../client/hub.ts";

export function bannerText(s: ConnectionStatus): string | null {
  switch (s.kind) {
    case "connected":
      return null;
    case "unpaired":
      return "No hub paired";
    case "unauthorized":
      return "Token rejected (unauthorized)";
    case "disconnected":
      return `Can't reach the hub: ${s.reason ?? "unknown"}`;
    case "connecting":
      // Primer intento: nada; desde el 2º sale el aviso (estado 4).
      return s.attempt >= 2 ? `Can't reach the hub: connecting (attempt ${s.attempt})` : null;
  }
}

export function ConnectionBanner({
  status,
  onRetry,
}: {
  status: ConnectionStatus;
  onRetry: () => void;
}): ReactElement | null {
  const text = bannerText(status);
  if (text === null) return null;
  const showRetry = status.kind === "disconnected" || status.kind === "connecting";
  return (
    <ErrorBanner
      tone="warn"
      title={text}
      testid="connection_status"
      action={
        showRetry && (
          <button data-testid="retry_now" className="kit-banner__retry" type="button" onClick={onRetry}>
            Retry now
          </button>
        )
      }
    />
  );
}
