// Lectura de una sesión suelta (sesiones.md 3–5, 7), como LooseRead.kt:
// cabecera con la carpeta, insignia del runtime (y máquina) y el título debajo;
// historial en solo lectura y pie para continuar en una copia o en el sitio.
import { useEffect, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../kit/Button.tsx";
import { EmptyHint, EmptyState } from "../kit/EmptyState.tsx";
import { ErrorBanner } from "../kit/ErrorBanner.tsx";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { Spinner } from "../kit/Spinner.tsx";
import { Chip } from "../kit/Chip.tsx";
import type { LooseHistoryMessage, LooseSession, NodeInfo } from "./types.ts";
import { folderLabel } from "./types.ts";
import { nodeOf } from "./store.ts";
import { hubRequest } from "../client/hub-request.ts";
import { RuntimeBadge, machineLabel } from "./runtime.tsx";
import { Transcript } from "./Transcript.tsx";
import "./sessions.css";

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function LooseDetail({ session, nodes }: { session: LooseSession | null; nodes: NodeInfo[] | null }): ReactElement {
  const [messages, setMessages] = useState<LooseHistoryMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [continuing, setContinuing] = useState(false);
  const [continueError, setContinueError] = useState<string | null>(null);
  const [justRead, setJustRead] = useState(false);
  const [forked, setForked] = useState<string | null>(null);
  const navigate = useNavigate();
  const node = nodeOf(nodes, session?.nodeId);
  const offline = !!node && !node.online;

  useEffect(() => {
    if (!session) return;
    setError(null);
    hubRequest<{ messages?: LooseHistoryMessage[] }>("loose.history", { runtime: session.runtime, id: session.id })
      .then((h) => setMessages(Array.isArray(h.messages) ? h.messages : []))
      .catch((e: unknown) => setError(errText(e)));
  }, [session, reloadKey]);

  async function cont(mode: "fork" | "here"): Promise<void> {
    if (!session || continuing) return;
    setContinuing(true);
    setContinueError(null);
    try {
      const created = await hubRequest<{ id?: string }>("loose.continue", { runtime: session.runtime, id: session.id, mode });
      if (mode === "fork" && created.id) setForked(created.id);
      else navigate(`/session/${created.id ?? session.id}`);
    } catch (e) {
      setContinueError(errText(e));
    } finally {
      setContinuing(false);
    }
  }

  if (!session) {
    return (
      <main data-testid="loose_detail" className="screen">
        <ScreenHeader title="Session" back="/loose" />
        <EmptyState title="Session not found" text="It may have been deleted in its app." testid="loose_not_found" />
      </main>
    );
  }
  const machine = machineLabel(nodes, session.nodeId);
  const inUse = (
    <p data-testid="loose_in_use_warning" className="loose-footer__warn">
      This session may be open in another app. Writing here and there at once can mix the conversation.
    </p>
  );
  return (
    <main data-testid="loose_detail" className="screen loose-read">
      <ScreenHeader
        title={folderLabel(session.projectDir)}
        back="/loose"
        subtitle={
          <span className="loose-read__sub">
            <RuntimeBadge runtime={session.runtime} />
            {machine && <Chip text={machine} size="small" testid={offline ? "loose_machine_offline" : "loose_machine"} />}
            <span className="loose-read__title">{session.title}</span>
          </span>
        }
      />
      <div className="loose-read__body">
        {error ? (
          <ErrorBanner
            tone="err"
            title="Could not load the history"
            text={error}
            action={<Button variant="secondary" onClick={() => setReloadKey((k) => k + 1)}>Retry</Button>}
          />
        ) : messages === null ? (
          <Spinner text="Loading history…" />
        ) : messages.length === 0 ? (
          <EmptyHint text="No messages in this session yet." />
        ) : (
          <Transcript items={messages.map((m, i) => ({ key: String(i), role: m.role, text: m.text, testid: "loose_message" }))} />
        )}
      </div>
      <footer className="loose-footer">
        {offline ? (
          <p data-testid="loose_offline_note" className="loose-footer__warn">
            {node?.name} is offline. The conversation continues when it reconnects.
          </p>
        ) : forked ? (
          <>
            <p data-testid="loose_forked_from" className="loose-footer__note">Copy of {session.title}</p>
            <Button variant="primary" testid="loose_open_copy" onClick={() => navigate(`/session/${forked}`)}>
              Open the copy
            </Button>
          </>
        ) : (
          <>
            {continueError && <p role="alert" className="loose-footer__err">{continueError}</p>}
            {session.inUse && inUse}
            {session.canFork ? (
              <>
                <Button variant="primary" testid="loose_continue_fork" disabled={continuing} onClick={() => void cont("fork")}>
                  {continuing ? "Creating copy…" : "Continue in a copy"}
                </Button>
                <p className="loose-footer__note">The original stays as it is; you can keep using it in its app.</p>
              </>
            ) : justRead ? (
              <div className="loose-footer__row">
                <span className="loose-footer__note">Read-only mode</span>
                <Button variant="ghost" onClick={() => setJustRead(false)}>Continue here</Button>
              </div>
            ) : (
              <div className="loose-footer__row">
                <Button variant="primary" testid="loose_continue_here" disabled={continuing} onClick={() => void cont("here")}>
                  {continuing ? "Opening…" : "Continue here"}
                </Button>
                <Button variant="secondary" testid="loose_continue_just_read" onClick={() => setJustRead(true)}>
                  Just read
                </Button>
              </div>
            )}
          </>
        )}
      </footer>
    </main>
  );
}
