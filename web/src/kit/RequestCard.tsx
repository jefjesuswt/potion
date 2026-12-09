// Esqueleto común de lo que el agente te pide en el chat (tarjeta-de-peticion.md):
// un permiso, unas preguntas (clarify) o un plan para revisar. Misma estructura
// que RequestCard nativo (Compose) y GPUI (request_card.rs): mascota o icono,
// título con subtítulos, pastilla de estado, cuerpo y botones a la derecha.
// Mientras espera (waiting) el borde es de aviso y se anuncia (liveRegion).
import type { HTMLAttributes, ReactElement, ReactNode } from "react";

export function RequestCard({
  title,
  waiting,
  titleClass,
  leading,
  subtitle,
  status,
  actions,
  children,
  testid = "request_card",
  className,
  ...rest
}: {
  title: string;
  waiting: boolean;
  /** Tinte del título según estado (warn/info/ok): clase kit-requestcard--title-*. */
  titleClass?: string;
  leading?: ReactNode;
  subtitle?: ReactNode;
  status?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  testid?: string;
  className?: string;
} & HTMLAttributes<HTMLDivElement>): ReactElement {
  const cls = [
    "kit-requestcard",
    waiting ? "kit-requestcard--waiting" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      data-testid={testid}
      data-component="RequestCard"
      data-waiting={waiting}
      aria-live={waiting ? "polite" : undefined}
      className={cls}
      {...rest}
    >
      <div className="kit-requestcard--header">
        {leading}
        <div className="kit-requestcard--titles">
          <div className={["kit-requestcard--title", titleClass].filter(Boolean).join(" ")}>{title}</div>
          {subtitle}
        </div>
        {status}
      </div>
      {children}
      {actions && <div className="kit-requestcard--actions">{actions}</div>}
    </div>
  );
}
