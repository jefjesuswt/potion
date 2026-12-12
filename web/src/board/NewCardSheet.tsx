// «New card» del tablero (BoardScreen.kt: «+» de la cabecera): título,
// descripción y environment; card.create y la tarjeta entra en el tablero.
import { useState, type ReactElement } from "react";
import { useHub } from "../client/context.tsx";
import { Button } from "../kit/Button.tsx";
import { Select } from "../kit/Menu.tsx";
import { Sheet } from "../kit/Sheet.tsx";
import { displayEnv } from "../sessions/types.ts";
import type { Card } from "./types.ts";

export function NewCardSheet({
  envs,
  initialEnv,
  onCreated,
  onDismiss,
}: {
  envs: string[];
  initialEnv: string | null;
  onCreated: (c: Card) => void;
  onDismiss: () => void;
}): ReactElement {
  const hub = useHub();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [env, setEnv] = useState(initialEnv ?? envs[0] ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function create(): Promise<void> {
    if (!title.trim() || !env || busy) return;
    setBusy(true);
    setError(null);
    try {
      onCreated(await hub.request<Card>("card.create", { projectDir: env, title: title.trim(), body: body.trim() }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  return (
    <Sheet title="New card" onDismiss={onDismiss} testid="new_card_sheet">
      <div className="board-form">
        <input
          data-testid="new_card_title"
          className="kit-input board-form__field"
          placeholder="Title"
          aria-label="Title"
          value={title}
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          data-testid="new_card_body"
          className="kit-input board-form__field board-form__area"
          placeholder="What has to be done"
          aria-label="Description"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        {envs.length > 0 ? (
          <Select label="Environment" value={env} options={envs.map((e) => ({ value: e, label: displayEnv(e) }))} onChange={setEnv} testid="new_card_env" />
        ) : (
          <p className="board-muted">No environments yet: start a chat in a folder first.</p>
        )}
        {error && <p role="alert" className="board-error">{error}</p>}
        <Button variant="primary" data-testid="new_card_create" disabled={!title.trim() || !env || busy} onClick={() => void create()}>
          Create card
        </Button>
      </div>
    </Sheet>
  );
}
