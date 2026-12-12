// Sesiones sueltas (sesiones.md): lista/historial de otros runtimes, continuar
// con copia o en el sitio, aviso si está en uso, nota si el nodo está offline.
import { useEffect, useState, type ReactElement } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Chip } from "../kit/Chip.tsx";
import { ListRow } from "../kit/ListRow.tsx";
import { Button } from "../kit/Button.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Tabs } from "../kit/Tabs.tsx";
import type { LooseHistoryMessage, LooseSession, NodeInfo } from "./types.ts";
import { displayEnv, relativeTime } from "./types.ts";
import { nodeOf } from "./store.ts";
import { hubRequest } from "../client/hub-request.ts";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";

const RUNTIME_LABEL: Record<LooseSession["runtime"], string> = {
  claude: "Claude Code",
  opencode: "opencode",
  agy: "Antigravity",
};

export function runtimeLabel(runtime: LooseSession["runtime"]): string {
  return RUNTIME_LABEL[runtime] ?? runtime;
}

export function LooseList({
  loose,
  looseSearched,
  nodes,
  loaded,
}: {
  loose: LooseSession[] | null;
  looseSearched: string[];
  nodes: NodeInfo[] | null;
  loaded: boolean;
}): ReactElement {
  const [runtime, setRuntime] = useState<string>("all");
  const [machine, setMachine] = useState<string>("all");
  const navigate = useNavigate();
  if (!loaded) return <main data-testid="loose_list">Loading…</main>;
  const list = [...(loose ?? [])].sort((a, b) => b.updatedAt - a.updatedAt);
  const multiMachine = (nodes ?? []).length > 0;
  const now = Date.now();
  const runtimes = [...new Set(list.map((s) => s.runtime))];
  const machineOf = (s: LooseSession): string => s.nodeId ?? "main";
  const machineLabel = (s: LooseSession): string | null => {
    if (!multiMachine) return null;
    const node = nodeOf(nodes, s.nodeId);
    return node ? `${node.name}${!node.online ? " · offline" : ""}` : "This machine";
  };
  const visible = list.filter(
    (s) => (runtime === "all" || s.runtime === runtime) && (machine === "all" || machineOf(s) === machine),
  );
  const subtitle = multiMachine ? "on your machines" : undefined;
  return (
    <main data-testid="loose_list">
      <ScreenHeader title="Sessions" back="/" backPhoneOnly />
      {subtitle && <p>{subtitle}</p>}
      <Link data-testid="loose_new" className="board-tile__title" to="/loose/new">
        New session
      </Link>
      <Tabs
        testid="loose_runtime_filter"
        tabs={[
          { id: "all", label: "All", testid: "loose_filter_all" },
          ...runtimes.map((r) => ({ id: r, label: runtimeLabel(r as LooseSession["runtime"]), testid: `loose_filter_${r}` })),
        ]}
        selected={runtime}
        onSelect={(id) => setRuntime(id)}
      />
      {multiMachine && (
        <Tabs
          testid="loose_machine_filter"
          tabs={[
            { id: "all", label: "All machines", testid: "loose_filter_machine_all" },
            { id: "main", label: "This machine", testid: "loose_filter_machine_main" },
            ...(nodes ?? []).map((n) => ({ id: n.id, label: n.name, testid: `loose_filter_machine_${n.id}` })),
          ]}
          selected={machine}
          onSelect={(id) => setMachine(id)}
        />
      )}
      {visible.length === 0 ? (
        <EmptyState
          title="No sessions found on this machine"
          text={looseSearched.length > 0 ? `Looked in: ${looseSearched.join(", ")}` : undefined}
          testid="empty_state"
        />
      ) : null}
      {visible.map((s) => {
        const label = machineLabel(s);
        return (
          <ListRow
            key={`${s.runtime}:${s.id}`}
            testid={`loose_session_row_${s.id}`}
            title={s.title}
            subtitle={[displayEnv(s.projectDir), relativeTime(s.updatedAt, now), label].filter(Boolean).join(" · ")}
            trailing={
              <>
                {label && <span data-testid="loose_machine">{label}</span>}{" "}
                <Chip text={runtimeLabel(s.runtime)} tone="neutral" testid="loose_runtime_badge" />
              </>
            }
            onClick={() => navigate(`/loose/${s.runtime}/${encodeURIComponent(s.id)}`)}
          />
        );
      })}
    </main>
  );
}

/** Id de persona para arrancar una suelta: convención del hub
 * (`loosePersonaId` en hub/src/personas/loose-personas.ts: `loose-<runtime>`),
 * resuelta por `Personas.get` a la persona implícita del runtime. */
export function loosePersonaId(runtime: string): string {
  return `loose-${runtime}`;
}

/** Carpetas recientes de una máquina: las de sus sesiones sueltas, por novedad. */
export function recentFolders(loose: LooseSession[], machine: string): string[] {
  const latest = new Map<string, number>();
  for (const s of loose) {
    if ((s.nodeId ?? "main") !== machine) continue;
    latest.set(s.projectDir, Math.max(latest.get(s.projectDir) ?? 0, s.updatedAt));
  }
  return [...latest.entries()].sort((a, b) => b[1] - a[1]).map(([dir]) => dir);
}

export function LooseNew({ nodes, loose }: { nodes: NodeInfo[] | null; loose: LooseSession[] | null }): ReactElement {
  const [runtimes, setRuntimes] = useState<{ runtime: string; name: string; nodeId?: string }[]>([]);
  const [runtime, setRuntime] = useState("");
  const [machine, setMachine] = useState("main");
  const [folder, setFolder] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const [browsePath, setBrowsePath] = useState("");
  const [browseEntries, setBrowseEntries] = useState<{ name: string; path: string }[] | null>(null);
  const [browseParent, setBrowseParent] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    hubRequest<{ runtime: string; name: string; nodeId?: string }[]>("loose.runtimes", {})
      .then((r) => setRuntimes(Array.isArray(r) ? r : []))
      .catch(() => setRuntimes([]));
  }, []);
  // Solo los runtimes instalados en la máquina elegida (sesiones.md 6).
  const options = runtimes.filter((r) => (machine === "main" ? !r.nodeId : r.nodeId === machine));
  useEffect(() => {
    if (!options.some((r) => r.runtime === runtime)) setRuntime(options[0]?.runtime ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [machine, runtimes]);

  async function start(): Promise<void> {
    setError(null);
    try {
      const created = await hubRequest<{ id?: string }>(
        "session.start",
        { personaId: loosePersonaId(runtime), projectDir: folder || undefined, nodeId: machine === "main" ? undefined : machine, text },
      );
      navigate(`/session/${created.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function browse(path?: string): Promise<void> {
    setError(null);
    try {
      const listing = await hubRequest<{ path?: string; parent?: string | null; entries?: { name: string; path: string }[] }>(
        "fs.list",
        { path: path || undefined, nodeId: machine === "main" ? undefined : machine },
      );
      setBrowsePath(listing.path ?? path ?? "");
      setBrowseParent(listing.parent ?? null);
      setBrowseEntries(Array.isArray(listing.entries) ? listing.entries : []);
      setBrowsing(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const recents = recentFolders(loose ?? [], machine);

  return (
    <main data-testid="loose_new">
      <ScreenHeader title="New session" back="/loose" />
      {error && <p role="alert">{error}</p>}
      <label>
        Runtime{" "}
        <select aria-label="Runtime" className="kit-select" value={runtime} onChange={(e) => setRuntime(e.target.value)}>
          {options.map((r) => (
            <option key={`${r.nodeId ?? "main"}:${r.runtime}`} value={r.runtime}>{r.name}</option>
          ))}
        </select>
      </label>
      {(nodes ?? []).length > 0 && (
        <label>
          Machine{" "}
          <select aria-label="Machine" className="kit-select" value={machine} onChange={(e) => setMachine(e.target.value)} data-testid="loose_pick_machine">
            <option value="main" data-testid="loose_pick_machine_main">This machine</option>
            {(nodes ?? []).map((n) => (
              <option key={n.id} value={n.id} data-testid={`loose_pick_machine_${n.id}`}>{n.name}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Folder <input aria-label="Folder" className="kit-input" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="No environment" />
      </label>
      {recents.length > 0 && (
        <div role="group" aria-label="Recent folders">
          {recents.map((dir) => (
            <button key={dir} type="button" data-testid="loose_recent_folder" data-path={dir} onClick={() => setFolder(dir)}>
              {displayEnv(dir)}
            </button>
          ))}
        </div>
      )}
      <Button variant="secondary" testid="loose_browse" onClick={() => void browse()}>
        Browse…
      </Button>
      {browsing && (
        <div data-testid="loose_browse_list">
          <p>{browsePath}</p>
          {browseParent && (
            <Button variant="ghost" testid="loose_browse_up" onClick={() => void browse(browseParent)}>
              Up
            </Button>
          )}
          {(browseEntries ?? []).map((e) => (
            <button key={e.path} type="button" data-testid={`loose_browse_row_${e.name}`} data-path={e.path} onClick={() => void browse(e.path)}>
              {e.name}
            </button>
          ))}
          <Button
            variant="primary"
            testid="loose_browse_use"
            onClick={() => {
              setFolder(browsePath);
              setBrowsing(false);
            }}
          >
            Use this folder
          </Button>
        </div>
      )}
      <label>
        First message <input aria-label="First message" className="kit-input" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <Button variant="primary" onClick={() => void start()} disabled={!runtime || !text.trim()}>
        Start
      </Button>
    </main>
  );
}

export function LooseDetail({ session, nodes }: { session: LooseSession | null; nodes: NodeInfo[] | null }): ReactElement {
  const [messages, setMessages] = useState<LooseHistoryMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [forked, setForked] = useState<string | null>(null);
  const navigate = useNavigate();
  const node = nodeOf(nodes, session?.nodeId);
  const offline = node && !node.online;

  useEffect(() => {
    if (!session) return;
    hubRequest<{ messages?: LooseHistoryMessage[] }>("loose.history", { runtime: session.runtime, id: session.id })
      .then((h) => setMessages(Array.isArray(h.messages) ? h.messages : []))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [session]);

  async function cont(mode: "fork" | "here"): Promise<void> {
    if (!session) return;
    setError(null);
    try {
      const created = await hubRequest<{ id?: string }>("loose.continue", { runtime: session.runtime, id: session.id, mode });
      if (mode === "fork" && created.id) {
        setForked(created.id);
        return;
      }
      navigate(`/session/${created.id ?? session.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  if (!session) return <main data-testid="loose_detail">Session not found. <Link to="/loose">Back</Link></main>;
  return (
    <main data-testid="loose_detail">
      <ScreenHeader title={session.title} back="/loose" />
      <p>
        {runtimeLabel(session.runtime)} · {displayEnv(session.projectDir)}
        {node ? ` · ${node.name}${offline ? " · offline" : ""}` : ""}
      </p>
      {offline && <p data-testid="loose_machine_offline">{node?.name} · offline</p>}
      {offline && <p data-testid="loose_offline_note">{node?.name} is offline. The conversation continues when it reconnects.</p>}
      {error && <p role="alert">{error}</p>}
      {messages === null ? <p>Loading…</p> : messages.map((m, i) => <p key={i}><strong>{m.role}:</strong> {m.text}</p>)}
      {offline ? null : session.canFork ? (
        <>
          {session.inUse && (
            <p data-testid="loose_in_use_warning">
              This session may be open in another app. Writing here and there at once can mix the conversation.
            </p>
          )}
          <Button variant="primary" testid="loose_continue_fork" onClick={() => void cont("fork")}>
            Continue in a copy
          </Button>
          <p>The original stays as it is; you can keep using it in its app.</p>
        </>
      ) : (
        <>
          {session.inUse && (
            <p data-testid="loose_in_use_warning">
              This session may be open in another app. Writing here and there at once can mix the conversation.
            </p>
          )}
          <Button variant="primary" testid="loose_continue_here" onClick={() => void cont("here")}>
            Continue here
          </Button>
        </>
      )}
      {forked && <p data-testid="loose_forked_from">Copy of {session.title}. <Link to={`/session/${forked}`}>Open the copy</Link></p>}
      {!offline && (
        <Button variant="ghost" testid="loose_continue_just_read" onClick={() => navigate("/loose")}>
          Just read
        </Button>
      )}
    </main>
  );
}
