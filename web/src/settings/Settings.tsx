// Ajustes mínimos vivos (ajustes.md + emparejar.md estado 6): índice con la
// fila de Hub y subpágina Hub con Unpair. Las demás secciones llegan en sus
// tarjetas sin tocar estas rutas.
import type { ReactElement } from "react";
import { Link } from "react-router-dom";

export function SettingsIndex(): ReactElement {
  return (
    <main data-testid="settings_index">
      <h1>Settings</h1>
      <Link data-testid="settings_nav_hub" to="/settings/hub">
        Hub
      </Link>
    </main>
  );
}

export function SettingsHub({ onUnpair }: { onUnpair: () => void }): ReactElement {
  return (
    <main data-testid="settings_section_hub">
      <h1>Hub</h1>
      <button data-testid="unpair_button" type="button" onClick={onUnpair}>
        Unpair
      </button>
    </main>
  );
}
