// Pantalla de emparejar (emparejar.md estados 1-3), como PairingScreen.kt:
// columna centrada de 420 con la mascota de Potion, título, explicación, el
// campo del PIN o token y «Pair». Sin token no hay app, solo esto. Acepta el
// token largo o un PIN de 6 dígitos (ese se cambia por el token con POST /pair
// antes de validar). Sin campo de URL: la web la sirve el propio hub.
import { useState, type FormEvent, type ReactElement } from "react";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { Button } from "../kit/Button.tsx";
import { LabeledField } from "../kit/Page.tsx";
import "./pairing.css";

export function PairScreen({
  error,
  busy,
  onPair,
}: {
  /** Error claro (token malo, PIN malo o bloqueo): unauthorized o validación local. */
  error?: string | null;
  /** Conectando: desactiva el botón. */
  busy?: boolean;
  onPair: (token: string) => void;
}): ReactElement {
  const [value, setValue] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    const secret = value.trim();
    if (!secret) {
      setLocalError("Paste a token first");
      return;
    }
    setLocalError(null);
    onPair(secret);
  };
  const shown = localError ?? error;
  const digits = value.replace(/\s/g, "");
  const isToken = digits.length > 6 && !/^\d+$/.test(digits);
  return (
    <main data-testid="pair_screen" className="pair-screen">
      <form className="pair-screen__col" onSubmit={submit}>
        <Mascot shape="flask" color="violet" primary state={shown ? "error" : "idle"} size={64} />
        <h1 className="pair-screen__title">Pair with hub</h1>
        <p className="pair-screen__text">Enter the 6-digit PIN or paste the hub token</p>
        {shown && (
          <p className="pair-screen__error" data-testid="pair_error" role="alert">
            {shown}
          </p>
        )}
        <LabeledField
          label="6-digit PIN or token"
          value={value}
          placeholder="482915"
          password={isToken}
          testid="pair_input"
          onChange={(v) => {
            setValue(v);
            setLocalError(null);
          }}
        />
        <div className="pair-screen__actions">
          <Button type="submit" testid="pair_button" disabled={!!busy}>
            {busy ? "Connecting…" : "Pair"}
          </Button>
        </div>
      </form>
    </main>
  );
}
