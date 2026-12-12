// Nueva sesión suelta (sesiones.md 6), como LooseNew.kt: máquina (con nodos),
// runtime instalado en ella y carpeta (recientes, «No environment» o explorar)
// en píldoras; el primer mensaje, en el compositor de abajo, hace
// `session.start` con `loose-<runtime>` y el `nodeId` de la máquina.
import { useEffect, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../kit/Button.tsx";
import { ChipStrip } from "../kit/ChipStrip.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { ErrorBanner } from "../kit/ErrorBanner.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { SegmentChip } from "../kit/SegmentChip.tsx";
import { Spinner } from "../kit/Spinner.tsx";
import type { LooseSession, NodeInfo } from "./types.ts";
import { displayEnv } from "./types.ts";
import { hubRequest } from "../client/hub-request.ts";
import { RuntimeBadge } from "./runtime.tsx";
import { loosePersonaId, recentFolders } from "./LooseSessions.tsx";
import "./sessions.css";

type RuntimeInfo = { runtime: string; name: string; nodeId?: string };
type Entry = { name: string; path: string };
const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** Las dos últimas carpetas de una ruta («…/coding/demo-app»): el final es lo que importa. */
const tailPath = (p: string): string => {
  const parts = p.replace(/\/+$/, "").split("/").filter(Boolean);
  return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : p;
};

export function LooseNew({ nodes, loose }: { nodes: NodeInfo[] | null; loose: LooseSession[] | null }): ReactElement {
  const [runtimes, setRuntimes] = useState<RuntimeInfo[] | null>(null);
  const [runtime, setRuntime] = useState("");
  const [machine, setMachine] = useState("main");
  const [folder, setFolder] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [browse, setBrowse] = useState<{ path: string; parent: string | null; entries: Entry[] } | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    hubRequest<RuntimeInfo[]>("loose.runtimes", {})
      .then((r) => setRuntimes(Array.isArray(r) ? r : []))
      .catch((e: unknown) => (setRuntimes([]), setError(errText(e))));
  }, []);
  // Solo los runtimes instalados en la máquina elegida (sesiones.md 6).
  const options = (runtimes ?? []).filter((r) => (machine === "main" ? !r.nodeId : r.nodeId === machine));
  useEffect(() => {
    if (!options.some((r) => r.runtime === runtime)) setRuntime(options[0]?.runtime ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [machine, runtimes]);
  const recents = recentFolders(loose ?? [], machine).slice(0, 5);
  const picked = options.find((r) => r.runtime === runtime);
  const machineName = machine === "main" ? "This machine" : (nodes ?? []).find((n) => n.id === machine)?.name ?? machine;
  const machineOnline = machine === "main" || (nodes ?? []).find((n) => n.id === machine)?.online !== false;
  const canSend = !!runtime && !!text.trim() && machineOnline;

  async function start(): Promise<void> {
    if (!canSend) return;
    setError(null);
    try {
      const created = await hubRequest<{ id?: string }>("session.start", {
        personaId: loosePersonaId(runtime),
        projectDir: folder || undefined,
        nodeId: machine === "main" ? undefined : machine,
        text: text.trim(),
      });
      navigate(`/session/${created.id}`);
    } catch (e) {
      setError(errText(e));
    }
  }

  async function open(path?: string): Promise<void> {
    setError(null);
    try {
      const listing = await hubRequest<{ path?: string; parent?: string | null; entries?: Entry[] }>("fs.list", {
        path: path || undefined,
        nodeId: machine === "main" ? undefined : machine,
      });
      setBrowse({ path: listing.path ?? path ?? "", parent: listing.parent ?? null, entries: Array.isArray(listing.entries) ? listing.entries : [] });
    } catch (e) {
      setError(errText(e));
    }
  }

  const machines = (nodes ?? []).length > 0 && (
    <ChipStrip label="Machine" testid="loose_pick_machine">
      <SegmentChip text="This machine" role="tab" selected={machine === "main"} testid="loose_pick_machine_main" onClick={() => setMachine("main")} />
      {(nodes ?? []).map((n) => (
        <SegmentChip
          key={n.id}
          text={n.online ? n.name : `${n.name} · offline`}
          role="tab"
          selected={machine === n.id}
          testid={`loose_pick_machine_${n.id}`}
          onClick={() => setMachine(n.id)}
        />
      ))}
    </ChipStrip>
  );

  return (
    <main data-testid="loose_new_screen" className="screen loose-new">
      <ScreenHeader
        title="New session"
        back="/loose"
        subtitle={picked ? <RuntimeBadge runtime={picked.runtime as LooseSession["runtime"]} /> : undefined}
      />
      {error && <ErrorBanner tone="err" title="Something went wrong" text={error} testid="loose_new_error" />}
      {runtimes === null ? (
        <div className="loose-loading">
          <Spinner text="Checking installed runtimes…" />
        </div>
      ) : options.length === 0 ? (
        <div className="loose-new__center">
          {machines}
          <EmptyState
            title="No runtimes installed"
            text={`Install Claude Code, opencode, or Antigravity on ${machineName.toLowerCase()} to start a session.`}
            testid="loose_no_runtimes"
          />
        </div>
      ) : (
        <div className="loose-new__center">
          <h2 className="loose-new__title">Start a session without a persona</h2>
          <p className="loose-new__hint">Pick a runtime and where to work.</p>
          {machines}
          <ChipStrip label="Runtime" testid="loose_pick_runtime">
            {options.map((r) => (
              <SegmentChip
                key={`${r.nodeId ?? "main"}:${r.runtime}`}
                text={r.name}
                role="tab"
                selected={r.runtime === runtime}
                testid={`loose_pick_runtime_${r.runtime}`}
                onClick={() => setRuntime(r.runtime)}
              />
            ))}
          </ChipStrip>
          <ChipStrip label="Folder" testid="loose_pick_folder">
            {recents.map((dir) => (
              <SegmentChip
                key={dir}
                text={displayEnv(dir)}
                variant="outline"
                role="tab"
                selected={folder === dir}
                testid="loose_recent_folder"
                leading={<Icon name="folder" size={16} />}
                onClick={() => setFolder(dir)}
              />
            ))}
            <SegmentChip text="No environment" variant="outline" role="tab" selected={folder === ""} testid="loose_no_env" onClick={() => setFolder("")} />
            <SegmentChip text="Browse…" variant="outline" role="button" testid="loose_browse" leading={<Icon name="search" size={16} />} onClick={() => void open(folder || undefined)} />
          </ChipStrip>
          {folder && !recents.includes(folder) && <p className="loose-new__hint" data-testid="loose_folder_picked">{folder}</p>}
          {browse && (
            <div className="loose-browse" data-testid="loose_browse_list">
              <div className="loose-browse__head">
                {browse.parent && (
                  <IconButton label="Up" size={32} testid="loose_browse_up" onClick={() => void open(browse.parent ?? undefined)}>
                    <Icon name="back" size={16} />
                  </IconButton>
                )}
                <span className="loose-browse__path" title={browse.path}>{tailPath(browse.path)}</span>
              </div>
              <div className="loose-browse__rows">
                {browse.entries.map((e) => (
                  <button key={e.path} type="button" className="loose-browse__row" data-testid={`loose_browse_row_${e.name}`} data-path={e.path} onClick={() => void open(e.path)}>
                    <Icon name="folder" size={18} />
                    <span>{e.name}</span>
                  </button>
                ))}
                {browse.entries.length === 0 && <p className="loose-new__hint">No folders here.</p>}
              </div>
              <div className="loose-browse__actions">
                <Button variant="ghost" onClick={() => setBrowse(null)}>Cancel</Button>
                <Button
                  variant="primary"
                  testid="loose_browse_use"
                  onClick={() => {
                    setFolder(browse.path);
                    setBrowse(null);
                  }}
                >
                  Use this folder
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      <footer className="loose-new__composer">
        <div className="loose-composer">
          <textarea
            data-testid="loose_new_text"
            className="loose-composer__input"
            aria-label="First message"
            rows={1}
            placeholder={!machineOnline ? `${machineName} is offline. The conversation continues when it reconnects.` : `Message ${picked?.name ?? "the agent"}…`}
            value={text}
            disabled={!machineOnline}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void start();
              }
            }}
          />
          <IconButton label="Start" size={38} fill="primary" testid="loose_new_send" disabled={!canSend} onClick={() => void start()}>
            <Icon name="send" size={18} />
          </IconButton>
        </div>
      </footer>
    </main>
  );
}
