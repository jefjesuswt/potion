// Nueva sesión con carpeta (chat.md estado 4): bienvenida «What are we working
// on?», proyectos recientes, `new_chat_no_env` y `new_chat_browse_folder`.
// Al enviar, `session.start` lleva el `projectDir` elegido (o ninguno).
import { useState, type ReactElement } from "react";
import { Button } from "../kit/Button.tsx";
import { ListRow } from "../kit/ListRow.tsx";

export function NewChat({
  persona,
  recents,
  home,
  onList,
  onStart,
}: {
  persona: string;
  recents: string[];
  home: string;
  onList: (path: string) => Promise<Array<{ name: string; path: string; isGit: boolean }>>;
  onStart: (projectDir: string | null, text: string) => void;
}): ReactElement {
  const [dir, setDir] = useState<string | null>(recents[0] ?? null);
  const [noEnv, setNoEnv] = useState(false);
  const [browse, setBrowse] = useState(home);
  const [entries, setEntries] = useState<Array<{ name: string; path: string; isGit: boolean }> | null>(null);
  const [text, setText] = useState("");

  const pick = dir ?? null;
  return (
    <main data-testid="new_chat" className="new-chat">
      <h2>What are we working on?</h2>
      {recents.map((r) => (
        <ListRow
          key={r}
          title={r}
          selected={!noEnv && pick === r}
          testid="new_chat_folder"
          onClick={() => {
            setDir(r);
            setNoEnv(false);
          }}
        />
      ))}
      <ListRow
        title="No environment"
        selected={noEnv}
        testid="new_chat_no_env"
        onClick={() => {
          setNoEnv(true);
          setDir(null);
        }}
      />
      <Button
        variant="secondary"
        testid="new_chat_browse_folder"
        onClick={() => {
          void onList(browse).then(setEntries);
        }}
      >
        Browse folders…
      </Button>
      {entries && (
        <div data-testid="new_chat_browse_list">
          <input data-testid="new_chat_browse_path" value={browse} onChange={(e) => setBrowse(e.target.value)} aria-label="Carpeta" />
          {entries.map((e) => (
            <ListRow
              key={e.path}
              title={e.name}
              selected={!noEnv && pick === e.path}
              testid="new_chat_folder"
              onClick={() => {
                setDir(e.path);
                setNoEnv(false);
              }}
            />
          ))}
        </div>
      )}
      <textarea data-testid="new_chat_text" className="new-chat__text" value={text} onChange={(e) => setText(e.target.value)} aria-label="Primer mensaje" />
      <Button
        variant="primary"
        testid="new_chat_start"
        disabled={text.trim() === ""}
        onClick={() => onStart(noEnv ? null : pick, text.trim())}
      >
        Empezar con {persona}
      </Button>
    </main>
  );
}
