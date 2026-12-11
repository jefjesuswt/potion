// Pantalla de emparejar (emparejar.md estados 1-3): sin token no hay app,
// solo este formulario. Acepta el token largo o un PIN de 6 dígitos (ese se
// cambia por el token con POST /pair antes de validar). Valida conectando con
// el hub: si el secreto es malo el estado pasa a unauthorized y aquí sale
// `pair_error` con el mensaje del hub tal cual.
import { useState, type FormEvent, type ReactElement } from "react";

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
  return (
    <main data-testid="pair_screen">
      <h1>Pair with hub</h1>
      <p>Enter the 6-digit PIN or paste the hub token</p>
      <form onSubmit={submit}>
        <input
          data-testid="pair_input"
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="6-digit PIN or token"
        />
        <button data-testid="pair_button" type="submit" disabled={!!busy}>
          Pair
        </button>
      </form>
      {shown && <p data-testid="pair_error">{shown}</p>}
      {busy && <p>Connecting…</p>}
    </main>
  );
}
