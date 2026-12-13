// "Pair another device" (emparejar.md estado 9): diálogo como
// PairDeviceDialog.kt (PotionDialog: surface, radio xl, título titleLarge,
// filas valor + «Copy», acciones abajo a la derecha) con la URL WebSocket y un
// PIN de un solo uso con su cuenta atrás. Sin QR (la web no tiene cámara).
import { useEffect, useState, type ReactElement } from "react";
import { hubRequest } from "../client/hub-request.ts";
import { Button } from "../kit/Button.tsx";
import "./pairing.css";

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

function PairValueRow({ label, value, testid, onCopy }: { label: string; value: string; testid: string; onCopy: () => void }): ReactElement {
  return (
    <div className="pair-value">
      <div className="pair-value__text">
        <span className="pair-value__label">{label}</span>
        <span className="pair-value__value" data-testid={testid}>
          {value}
        </span>
      </div>
      <Button variant="secondary" testid={`${testid}_copy`} onClick={onCopy}>
        Copy
      </Button>
    </div>
  );
}

export function PairDeviceView({
  info,
  now,
  busy,
  error,
  copied = null,
  onCopy = () => {},
  onNewPin,
  onClose,
}: {
  info: PairingInfo | null;
  now: number;
  busy: boolean;
  error: string | null;
  copied?: string | null;
  onCopy?: (label: string, text: string) => void;
  onNewPin: () => void;
  onClose: () => void;
}): ReactElement {
  const expired = info !== null && info.expiresAt <= now;
  return (
    <div className="pair-dialog-backdrop" onClick={onClose}>
      <section
        data-testid="pair_device_dialog"
        className="pair-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Pair another device"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="pair-dialog__title">Pair another device</h2>
        <div className="pair-dialog__body">
          <p className="pair-dialog__text">On the new device, open this hub page and enter the WebSocket URL and 6-digit PIN.</p>
          {error && (
            <p className="pair-dialog__error" data-testid="pair_device_error">
              {error}
            </p>
          )}
          {info === null && !error ? (
            <p className="pair-dialog__loading">Generating pairing code…</p>
          ) : info !== null ? (
            <>
              <PairValueRow label="WebSocket" value={info.wsUrl} testid="pair_device_url" onCopy={() => onCopy("WebSocket URL", info.wsUrl)} />
              <PairValueRow label="PIN (5 min)" value={groupPin(info.pin)} testid="pair_device_pin" onCopy={() => onCopy("PIN", info.pin)} />
              <p data-testid="pair_device_countdown" className={expired ? "pair-dialog__count pair-dialog__count--expired" : "pair-dialog__count"}>
                {expired ? "Expired — generate a new PIN." : `Expires in ${formatCountdown(info.expiresAt, now)}`}
              </p>
              {copied && <p className="pair-dialog__copied" data-testid="pair_device_copied">{copied}</p>}
            </>
          ) : null}
        </div>
        <div className="pair-dialog__actions">
          <Button variant="secondary" testid="pair_device_new_pin" onClick={onNewPin} disabled={busy}>
            New PIN
          </Button>
          <Button testid="pair_device_close" onClick={onClose}>
            Done
          </Button>
        </div>
      </section>
    </div>
  );
}

export function PairDeviceDialog({ onClose }: { onClose: () => void }): ReactElement {
  const [reloadKey, setReloadKey] = useState(0);
  const [info, setInfo] = useState<PairingInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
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
      copied={copied}
      onCopy={(label, text) => {
        void navigator.clipboard
          ?.writeText(text)
          .then(() => setCopied(`${label} copied`))
          .catch(() => setCopied(null));
      }}
      onNewPin={() => setReloadKey((k) => k + 1)}
      onClose={onClose}
    />
  );
}
