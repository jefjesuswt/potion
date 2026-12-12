// Cabecera de pantalla (Header.kt de Compose): atrás redondo, título grande en
// negrita y acciones a la derecha. `back` = ruta a la que vuelve; con `phoneOnly`
// el atrás solo se ve en el móvil (en escritorio la barra lateral ya navega).
import type { ReactElement, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "./Icon.tsx";
import { IconButton } from "./IconButton.tsx";

export function ScreenHeader({
  title,
  back,
  backPhoneOnly = false,
  subtitle,
  actions,
  testid = "screen_header",
}: {
  title: string;
  back?: string;
  backPhoneOnly?: boolean;
  subtitle?: ReactNode;
  actions?: ReactNode;
  testid?: string;
}): ReactElement {
  const navigate = useNavigate();
  return (
    <header className={back ? "kit-screen-header kit-screen-header--back" : "kit-screen-header"} data-testid={testid}>
      {back && (
        <IconButton
          label="Back"
          size={44}
          fill="surface"
          testid="screen_back"
          className={backPhoneOnly ? "kit-screen-header__back kit-phone-only" : "kit-screen-header__back"}
          onClick={() => navigate(back)}
        >
          <Icon name="back" size={18} />
        </IconButton>
      )}
      <div className="kit-screen-header__titles">
        <h1 className="kit-screen-header__title">{title}</h1>
        {subtitle && <div className="kit-screen-header__subtitle">{subtitle}</div>}
      </div>
      {actions && <div className="kit-screen-header__actions">{actions}</div>}
    </header>
  );
}
