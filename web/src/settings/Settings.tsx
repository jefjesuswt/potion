// Ajustes mínimos vivos (ajustes.md + emparejar.md estados 6 y 9): índice con
// la fila de Hub y subpágina Hub con Unpair y "Pair another device" (diálogo
// con URL + PIN, sin QR). Las demás secciones llegan en sus tarjetas sin tocar
// estas rutas.
import { useState, type ReactElement } from "react";
import { Link } from "react-router-dom";
import { PairDeviceDialog } from "../pairing/PairDevice.tsx";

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
  const [pairing, setPairing] = useState(false);
  return (
    <main data-testid="settings_section_hub">
      <h1>Hub</h1>
      <button data-testid="unpair_button" type="button" onClick={onUnpair}>
        Unpair
      </button>{" "}
      <button data-testid="pair_device_button" type="button" onClick={() => setPairing(true)}>
        Pair another device
      </button>
      {pairing && <PairDeviceDialog onClose={() => setPairing(false)} />}
    </main>
  );
}
