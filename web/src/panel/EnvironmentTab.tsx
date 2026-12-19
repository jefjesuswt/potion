// Pestaña Environment (EnvironmentView.kt, panel-agente.md W14-W16): dónde
// trabaja la sesión, la salud del repo, el contexto, la memoria de la persona y
// las sesiones que lanzó.
import type { ReactElement } from "react";
import type { RepoHealth } from "../board/harnessCards.ts";
import type { WorkspaceChanges } from "../chat/chatTypes.ts";
import { EmptyHint } from "../kit/EmptyState.tsx";
import type { AgentTabProps } from "./AgentTab.tsx";
import { ThreadRow } from "./AgentThreads.tsx";
import { ContextSection } from "./ContextSection.tsx";
import { environmentInfo } from "./environmentInfo.ts";
import { PanelCard, PanelError, PanelSection } from "./PanelSection.tsx";
import { RepoHealthSection } from "./RepoHealthSection.tsx";
import { useHubLoad, type HubLoad } from "./useHubLoad.ts";

/** Una nota de `persona.memory`. */
export interface MemoryNote {
  title: string;
  file: string;
  hook: string;
}

type Props = Pick<AgentTabProps, "session" | "persona" | "personas" | "contextTokens" | "models" | "changes" | "threads" | "onNavigate"> & {
  changesFailed: boolean;
};

export function EnvironmentTab(p: Props): ReactElement {
  const info = environmentInfo(p.session, p.models, p.changes);
  const health = useHubLoad<RepoHealth>("fs.health", info.path === null ? null : { dir: info.path, nodeId: p.session.nodeId });
  const memory = useHubLoad<MemoryNote[]>("persona.memory", { personaId: p.persona.id });
  const now = Date.now();
  return (
    <div data-testid="environment_tab">
      <PanelSection title="Environment">
        <dl className="panel-facts">
          <Fact label="Folder" value={info.folder} detail={info.path} />
          {info.path !== null && <Fact label="Branch" value={info.branch ?? branchStatus(p.changes, p.changesFailed)} />}
          <Fact label="Model" value={`${info.model} · ${info.mode}`} />
        </dl>
      </PanelSection>
      {info.path !== null && <RepoHealthSection health={health} />}
      <ContextSection tokens={p.contextTokens} />
      <MemorySection name={p.persona.name} memory={memory} />
      <PanelSection title="Background sessions" trailing={p.threads.length > 0 ? String(p.threads.length) : undefined}>
        {p.threads.length === 0 ? (
          <EmptyHint text="This session hasn't started any others." />
        ) : (
          <PanelCard>
            {[...p.threads].sort((a, b) => b.updatedAt - a.updatedAt).map((t) => (
              <ThreadRow key={t.id} thread={t} personas={p.personas} now={now} testid={`env_session_${t.id}`} onOpen={(id) => p.onNavigate(`/session/${id}`)} />
            ))}
          </PanelCard>
        )}
      </PanelSection>
    </div>
  );
}

function branchStatus(changes: WorkspaceChanges | null, failed: boolean): string {
  if (failed) return "Unknown";
  return changes ? "Not a git repository" : "…";
}

function Fact({ label, value, detail }: { label: string; value: string; detail?: string | null }): ReactElement {
  return (
    <div className="panel-fact">
      <dt>{label}</dt>
      <dd>
        <span className="panel-fact__value" title={value}>{value}</span>
        {detail && detail !== value && <span className="panel-fact__detail" title={detail}>{detail}</span>}
      </dd>
    </div>
  );
}

export function MemorySection({ name, memory }: { name: string; memory: HubLoad<MemoryNote[]> }): ReactElement {
  const notes = memory.value;
  return (
    <PanelSection title={`${name}'s memory`} trailing={notes ? `${notes.length} ${notes.length === 1 ? "note" : "notes"}` : undefined}>
      {notes?.map((n, i) => (
        <div key={i} className="panel-note" data-testid="memory_note">
          <span>{n.title}</span>
          {n.hook && <span className="panel-note__hook">{n.hook}</span>}
        </div>
      ))}
      {notes?.length === 0 && <EmptyHint text={`No notes yet. ${name} saves what it learns in its MEMORY.md.`} />}
      {!notes && (memory.failed ? <PanelError text="Couldn't load the notes." testid="memory_retry" onRetry={memory.reload} /> : <EmptyHint text="Loading…" />)}
    </PanelSection>
  );
}
