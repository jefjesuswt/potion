// Sesiones sueltas (sesiones.md): lista/historial de otros runtimes, continuar
// con copia o en el sitio, aviso si está en uso, nota si el nodo está offline.
import { useEffect, useState, type ReactElement } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Chip } from "../kit/Chip.tsx";
import { ListRow } from "../kit/ListRow.tsx";
import { Button } from "../kit/Button.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import type { LooseHistoryMessage, LooseSession, NodeInfo } from "./types.ts";
import { displayEnv } from "./types.ts";
import { nodeOf } from "./store.ts";
import { hubRequest } from "../client/hub-request.ts";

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
  const list = loose ?? [];
  const multiMachine = (nodes ?? []).length > 0;
  const runtimes = [...new Set(list.map((s) => s.runtime))];
  const machineOf = (s: LooseSession): string => s.nodeId ?? "main";
  const visible = list.filter(
    (s) => (runtime === "all" || s.runtime === runtime) && (machine === "all" || machineOf(s) === machine),
  );
  const subtitle = multiMachine ? "on your machines" : undefined;
  return (
    <main data-testid="loose_list">
      <h1>Sessions</h1>
      {subtitle && <p>{subtitle}</p>}
      <Link data-testid="loose_new" to="/loose/new">
        New session
      </Link>
      <div role="group" aria-label="Filter by runtime">
        {runtimes.map((r) => (
          <button key={r} type="button" data-testid={`loose_filter_${r}`} aria-pressed={runtime === r} onClick={() => setRuntime(runtime === r ? "all" : r)}>
            {runtimeLabel(r as LooseSession["runtime"])}
          </button>
        ))}
      </div>
      {multiMachine && (
        <div role="group" aria-label="Filter by machine">
          <button type="button" data-testid="loose_filter_machine_all" aria-pressed={machine === "all"} onClick={() => setMachine("all")}>
            All machines
          </button>
          <button type="button" data-testid="loose_filter_machine_main" aria-pressed={machine === "main"} onClick={() => setMachine(machine === "main" ? "all" : "main")}>
            This machine
          </button>
          {(nodes ?? []).map((n) => (
            <button key={n.id} type="button" data-testid={`loose_filter_machine_${n.id}`} aria-pressed={machine === n.id} onClick={() => setMachine(machine === n.id ? "all" : n.id)}>
              {n.name}
            </button>
          ))}
        </div>
      )}
      {visible.length === 0 ? (
        <EmptyState
          title="No sessions found on this machine"
          text={looseSearched.length > 0 ? `Looked in: ${looseSearched.join(", ")}` : undefined}
          testid="empty_state"
        />
      ) : null}
      {visible.map((s) => {
        const node = nodeOf(nodes, s.nodeId);
        const offline = node && !node.online;
        return (
          <ListRow
            key={`${s.runtime}:${s.id}`}
            testid={`loose_session_row_${s.id}`}
            title={s.title}
            subtitle={`${displayEnv(s.projectDir)}${node ? ` · ${node.name}${offline ? " · offline" : ""}` : ""}`}
            trailing={
              <>
                {node && <span data-testid="loose_machine">{node.name}</span>}{" "}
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

export function LooseNew({ nodes }: { nodes: NodeInfo[] | null }): ReactElement {
  const [runtimes, setRuntimes] = useState<{ runtime: string; name: string; nodeId?: string }[]>([]);
  const [runtime, setRuntime] = useState("");
  const [machine, setMachine] = useState("main");
  const [folder, setFolder] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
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
        { personaId: `loose-${runtime}`, projectDir: folder || undefined, nodeId: machine === "main" ? undefined : machine, text },
      );
      navigate(`/session/${created.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <main data-testid="loose_new">
      <h1>New session</h1>
      {error && <p role="alert">{error}</p>}
      <label>
        Runtime{" "}
        <select aria-label="Runtime" value={runtime} onChange={(e) => setRuntime(e.target.value)}>
          {options.map((r) => (
            <option key={`${r.nodeId ?? "main"}:${r.runtime}`} value={r.runtime}>{r.name}</option>
          ))}
        </select>
      </label>
      {(nodes ?? []).length > 0 && (
        <label>
          Machine{" "}
          <select aria-label="Machine" value={machine} onChange={(e) => setMachine(e.target.value)} data-testid="loose_pick_machine">
            <option value="main" data-testid="loose_pick_machine_main">This machine</option>
            {(nodes ?? []).map((n) => (
              <option key={n.id} value={n.id} data-testid={`loose_pick_machine_${n.id}`}>{n.name}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Folder <input aria-label="Folder" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="No environment" />
      </label>
      <label>
        First message <input aria-label="First message" value={text} onChange={(e) => setText(e.target.value)} />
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
      <h1>{session.title}</h1>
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
          <p data-testid="loose_in_use_warning">
            This session may be open in another app. Writing here and there at once can mix the conversation.
          </p>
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
