// Tarjeta de permiso sobre RequestCard (blast-radius.md incluido): quién lo
// pide («Kai wants to use Bash»), el comando en mono, el impacto destructivo
// (`perm_impact`) y Allow / Always / Deny. Con `defaultToNo` lo destacado es
// Deny y permitir pide un segundo toque (nunca se aprueba de un toque).
import { useState, type ReactElement, type ReactNode } from "react";
import { RequestCard } from "../kit/RequestCard.tsx";
import { Button } from "../kit/Button.tsx";
import type { PermissionDecision, PermissionRequest } from "./types.ts";

export function PermissionCard({
  request,
  personaName,
  subtitle,
  onRespond,
  leading,
  testid = "permission_card",
}: {
  /** Mascota de quien pide (en el chat). */
  leading?: ReactNode;
  request: PermissionRequest;
  personaName?: string;
  /** Debajo del título: la sesión (solo en Permisos). */
  subtitle?: string;
  onRespond: (decision: PermissionDecision, remember: boolean) => void;
  testid?: string;
}): ReactElement {
  const [confirming, setConfirming] = useState(false);
  const who = personaName ?? request.personaName ?? "The agent";
  return (
    <RequestCard
      title={`${who} wants to use ${request.displayName ?? request.toolName}`}
      waiting
      leading={leading}
      testid={testid}
      subtitle={subtitle ? <div className="kit-requestcard--subtitle">{subtitle}</div> : undefined}
      actions={
        request.defaultToNo ? (
          <>
            <Button variant="primary" onClick={() => onRespond("deny", false)}>
              Deny
            </Button>
            <Button
              variant="secondary"
              testid="perm_confirm"
              onClick={() => (confirming ? onRespond("allow", false) : setConfirming(true))}
            >
              {confirming ? "Confirm" : "Allow"}
            </Button>
          </>
        ) : (
          <>
            <Button variant="primary" onClick={() => onRespond("allow", false)}>
              Allow
            </Button>
            {request.canRemember && (
              <Button variant="secondary" onClick={() => onRespond("allow", true)}>
                Always
              </Button>
            )}
            <Button variant="secondary" onClick={() => onRespond("deny", false)}>
              Deny
            </Button>
          </>
        )
      }
    >
      {request.description && <p className="kit-requestcard--body">{request.description}</p>}
      <pre data-testid="perm_command" className="kit-requestcard--mono">
        {request.inputSummary}
      </pre>
      {request.impact && (
        <p data-testid="perm_impact" className="kit-requestcard--warn">
          {request.impact}
        </p>
      )}
      {request.decisionReason && <p className="kit-requestcard--body">Reason: {request.decisionReason}</p>}
      {request.blockedPath && <p className="kit-requestcard--body">Path: {request.blockedPath}</p>}
    </RequestCard>
  );
}
