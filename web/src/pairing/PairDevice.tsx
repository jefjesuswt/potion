// "Pair another device" (emparejar.md estado 9): enseña la URL WebSocket y un
// PIN de un solo uso con su cuenta atrás, más botón "New PIN". Como
// PairDeviceDialog.kt pero sin QR (la web no tiene cámara): mismo texto,
// mismos datos de `pairing.info`.
import { useEffect, useState, type ReactElement } from "react";
import { hubRequest } from "../client/hub-request.ts";

export interface PairingInfo {
  wsUrl: string;
  pin: string;
  expiresAt: number;
}

/** Cuenta atrás m:ss hasta expiresAt (0:00 caducado). Pura para el test. */
export function formatCountdown(expiresAt: number, now: number): string {
  const s = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Agrupa el PIN como Compose ("482915" → "482 915"). */
export function groupPin(pin: string): string {
  return pin.length === 6 ? `${pin.slice(0, 3)} ${pin.slice(3)}` : pin;
}

export function PairDeviceView({
  info,
  now,
  busy,
  error,
  onNewPin,
  onClose,
}: {
  info: PairingInfo | null;
  now: number;
  busy: boolean;
  error: string | null;
  onNewPin: () => void;
  onClose: () => void;
}): ReactElement {
  return (
    <section data-testid="pair_device_dialog">
      <h2>Pair another device</h2>
      <p>On the new device, open this hub page and enter the WebSocket URL and 6-digit PIN.</p>
      {error && <p data-testid="pair_device_error">{error}</p>}
      {info === null && !error ? (
        <p>Generating pairing code…</p>
      ) : info !== null ? (
        <>
          <p>
            WebSocket: <span data-testid="pair_device_url">{info.wsUrl}</span>
          </p>
          <p>
            PIN (5 min): <span data-testid="pair_device_pin">{groupPin(info.pin)}</span>
          </p>
          <p data-testid="pair_device_countdown">
            {info.expiresAt <= now ? "Expired — generate a new PIN." : `Expires in ${formatCountdown(info.expiresAt, now)}`}
          </p>
        </>
      ) : null}
      <button data-testid="pair_device_new_pin" type="button" onClick={onNewPin} disabled={busy}>
        New PIN
      </button>{" "}
      <button data-testid="pair_device_close" type="button" onClick={onClose}>
        Done
      </button>
    </section>
  );
}

export function PairDeviceDialog({ onClose }: { onClose: () => void }): ReactElement {
  const [reloadKey, setReloadKey] = useState(0);
  const [info, setInfo] = useState<PairingInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let alive = true;
    setBusy(true);
    setError(null);
    hubRequest<PairingInfo>("pairing.info", {})
      .then((r) => {
        if (alive) setInfo(r);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "Could not load pairing details.");
      })
      .finally(() => {
        if (alive) setBusy(false);
      });
    return () => {
      alive = false;
    };
  }, [reloadKey]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <PairDeviceView
      info={info}
      now={now}
      busy={busy}
      error={error}
      onNewPin={() => setReloadKey((k) => k + 1)}
      onClose={onClose}
    />
  );
}
