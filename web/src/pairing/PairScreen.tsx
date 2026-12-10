// Pantalla de emparejar (emparejar.md estados 1-2): sin token no hay app,
// solo este formulario. Valida conectando con el hub: si el token es malo
// el estado pasa a unauthorized y aquí sale `pair_error`.
import { useState, type FormEvent, type ReactElement } from "react";

export function PairScreen({
  error,
  busy,
  onPair,
}: {
  /** Error claro (token malo): unauthorized o validación local. */
  error?: string | null;
  /** Conectando: desactiva el botón. */
  busy?: boolean;
  onPair: (token: string) => void;
}): ReactElement {
  const [value, setValue] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    const token = value.trim();
    if (!token) {
      setLocalError("Paste a token first");
      return;
    }
    setLocalError(null);
    onPair(token);
  };
  const shown = localError ?? error;
  return (
    <main data-testid="pair_screen">
      <h1>Pair with hub</h1>
      <p>Paste the hub token</p>
      <form onSubmit={submit}>
        <input
          data-testid="pair_input"
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Paste the hub token"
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
