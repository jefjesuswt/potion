// Sesiones sueltas (sesiones.md 1–2), como LooseSessions.kt: cabecera con
// recargar y «+», píldoras de runtime (y de máquina con nodos) y filas con
// título, hora, insignia del runtime de su color y carpeta.
import { useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { Chip } from "../kit/Chip.tsx";
import { ChipStrip } from "../kit/ChipStrip.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { SegmentChip } from "../kit/SegmentChip.tsx";
import { Spinner } from "../kit/Spinner.tsx";
import { clickOnKey } from "../kit/a11y.ts";
import type { LooseSession, NodeInfo } from "./types.ts";
import { ago, folderLabel, isNoEnvironment } from "./types.ts";
import { useSessions } from "./store.ts";
import { ErrorBanner } from "../kit/ErrorBanner.tsx";
import { Button } from "../kit/Button.tsx";
import "./sessions.css";

export { LooseNew } from "./LooseNew.tsx";
export { LooseDetail } from "./LooseRead.tsx";
export { runtimeLabel } from "./runtime.tsx";
import { LOOSE_RUNTIMES, RuntimeBadge, machineLabel, runtimeLabel } from "./runtime.tsx";

export function LooseList({
  loose,
  looseSearched,
  nodes,
  loaded,
  error = null,
}: {
  loose: LooseSession[] | null;
  looseSearched: string[];
  nodes: NodeInfo[] | null;
  loaded: boolean;
  error?: string | null;
}): ReactElement {
  const [runtime, setRuntime] = useState<string>("all");
  const [machine, setMachine] = useState<string>("all");
  const [reloading, setReloading] = useState(false);
  const navigate = useNavigate();
  const list = [...(loose ?? [])].sort((a, b) => b.updatedAt - a.updatedAt);
  const multiMachine = (nodes ?? []).length > 0;
  const now = Date.now();
  const present = new Set(list.map((s) => s.runtime));
  const runtimes = LOOSE_RUNTIMES.filter((r) => present.has(r));
  const visible = list.filter(
    (s) => (runtime === "all" || s.runtime === runtime) && (machine === "all" || (s.nodeId ?? "main") === machine),
  );
  const reload = (): void => {
    setReloading(true);
    void useSessions.getState().reload().finally(() => setReloading(false));
  };
  return (
    <main data-testid="loose_list" className="screen loose-list">
      <ScreenHeader
        title="Sessions"
        back="/"
        backPhoneOnly
        subtitle={multiMachine ? "on your machines" : undefined}
        actions={
          <>
            <IconButton label="Reload sessions" size={44} testid="loose_reload" onClick={reload} disabled={reloading}>
              <Icon name="refresh" size={22} />
            </IconButton>
            <IconButton label="New session" size={44} testid="loose_new" onClick={() => navigate("/loose/new")}>
              <Icon name="plus" size={22} />
            </IconButton>
          </>
        }
      />
      {runtimes.length > 0 && (
        <ChipStrip label="Runtime" testid="loose_runtime_filter">
          <SegmentChip text="All" role="tab" selected={runtime === "all"} testid="loose_filter_all" onClick={() => setRuntime("all")} />
          {runtimes.map((r) => (
            <SegmentChip key={r} text={runtimeLabel(r)} role="tab" selected={runtime === r} testid={`loose_filter_${r}`} onClick={() => setRuntime(r)} />
          ))}
        </ChipStrip>
      )}
      {multiMachine && (
        <ChipStrip label="Machine" testid="loose_machine_filter">
          <SegmentChip text="All machines" role="tab" selected={machine === "all"} testid="loose_filter_machine_all" onClick={() => setMachine("all")} />
          <SegmentChip text="This machine" role="tab" selected={machine === "main"} testid="loose_filter_machine_main" onClick={() => setMachine("main")} />
          {(nodes ?? []).map((n) => (
            <SegmentChip key={n.id} text={n.name} role="tab" selected={machine === n.id} testid={`loose_filter_machine_${n.id}`} onClick={() => setMachine(n.id)} />
          ))}
        </ChipStrip>
      )}
      {error && (
        <ErrorBanner
          tone="err"
          title="Could not list sessions"
          text={error}
          testid="loose_error"
          action={<Button variant="secondary" onClick={reload}>Retry</Button>}
        />
      )}
      {!loaded || (loose === null && !error) ? (
        <div className="loose-loading" data-testid="loose_loading">
          <Spinner text="Loading sessions…" />
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          title="No sessions found on this machine"
          text={looseSearched.length > 0 ? `Looked in: ${looseSearched.join(", ")}` : undefined}
          testid="empty_state"
        />
      ) : (
        <div className="loose-rows">
          {visible.map((s) => (
            <LooseRow
              key={`${s.runtime}:${s.id}`}
              session={s}
              time={ago(s.updatedAt, now)}
              machine={machineLabel(nodes, s.nodeId)}
              onClick={() => navigate(`/loose/${s.runtime}/${encodeURIComponent(s.id)}`)}
            />
          ))}
        </div>
      )}
    </main>
  );
}

/** Fila de LooseSessionRow: título y hora; debajo, insignia, máquina y carpeta. */
function LooseRow({ session, time, machine, onClick }: { session: LooseSession; time: string; machine: string | null; onClick: () => void }): ReactElement {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open session ${session.title}`}
      className="loose-row"
      data-testid={`loose_session_row_${session.id}`}
      onClick={onClick}
      onKeyDown={(e) => clickOnKey(e, onClick)}
    >
      <span className="loose-row__top">
        <span className="loose-row__title">{session.title.trim() || "Untitled session"}</span>
        <span className="loose-row__time">{time}</span>
      </span>
      <span className="loose-row__meta">
        <RuntimeBadge runtime={session.runtime} />
        {machine && <Chip text={machine} size="small" testid="loose_machine" />}
        <span className="loose-row__folder">{folderLabel(session.projectDir)}</span>
      </span>
    </div>
  );
}

/** Id de persona para arrancar una suelta: convención del hub
 * (`loosePersonaId` en hub/src/personas/loose-personas.ts: `loose-<runtime>`),
 * resuelta por `Personas.get` a la persona implícita del runtime. */
export function loosePersonaId(runtime: string): string {
  return `loose-${runtime}`;
}

/** Carpetas recientes de una máquina: las de sus sesiones sueltas, por novedad,
 * sin la carpeta de chats del hub (Environment.kt `recentFolders`). */
export function recentFolders(loose: LooseSession[], machine: string): string[] {
  const latest = new Map<string, number>();
  for (const s of loose) {
    if ((s.nodeId ?? "main") !== machine || isNoEnvironment(s.projectDir)) continue;
    latest.set(s.projectDir, Math.max(latest.get(s.projectDir) ?? 0, s.updatedAt));
  }
  return [...latest.entries()].sort((a, b) => b[1] - a[1]).map(([dir]) => dir);
}
