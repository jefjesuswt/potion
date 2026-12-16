// Pestaña Agent (panel-agente.md): un vistazo de la sesión por secciones.
import { useState, type ReactElement } from "react";
import { viewerPath, type Artifact } from "../artifacts/store.ts";
import { effortLabel, modeLabel, modelLabel } from "../chat/chatModel.ts";
import type { ModelOption, PersonaRef, WorkspaceChanges } from "../chat/chatTypes.ts";
import type { ChatViewSession } from "../chat/ChatView.tsx";
import type { FeedItem } from "../chat/transcript.ts";
import type { ThreadRef } from "../chat/threads.ts";
import { Chip, type Tone } from "../kit/Chip.tsx";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { listMascot, personaLook } from "../kit/mascot/look.ts";
import { PlanSummary } from "../requests/PlanDoc.tsx";
import { folderLabel, isNoEnvironment, plainPreview, stateTitle, type SessionState } from "../sessions/types.ts";
import { isRunning } from "../terminal/tasks.ts";
import { AgentThreads } from "./AgentThreads.tsx";
import { filesLabel } from "./ChangesTab.tsx";
import { DiffStats, PanelCard, PanelRow, PanelSection } from "./PanelSection.tsx";
import { PlanReader } from "./PlanReader.tsx";
import type { McpConnector, PanelData } from "./usePanelData.ts";

/** Ventana de contexto de referencia, la misma de Compose y GPUI. */
const CONTEXT_WINDOW_TOKENS = 200_000;

export interface AgentTabProps {
  session: ChatViewSession;
  persona: PersonaRef;
  personas: PersonaRef[];
  items: FeedItem[];
  contextTokens: number;
  models: ModelOption[];
  changes: WorkspaceChanges | null;
  threads: ThreadRef[];
  data: PanelData;
  onChanges: () => void;
  onTasks: () => void;
  onNavigate: (path: string) => void;
}

export function AgentTab(p: AgentTabProps): ReactElement {
  const [planOpen, setPlanOpen] = useState(false);
  const { plan, tasks, outputs, connectors } = p.data;
  const runningTasks = tasks.filter(isRunning).length;
  if (planOpen && plan) return <PlanReader plan={plan} onBack={() => setPlanOpen(false)} />;
  return (
    <div data-testid="agent_tab">
      <PanelSection title="Now">
        <NowCard session={p.session} persona={p.persona} items={p.items} />
      </PanelSection>
      <AgentThreads threads={p.threads} personas={p.personas} now={Date.now()} onOpen={(id) => p.onNavigate(`/session/${id}`)} onMore={() => p.onNavigate("/tasks")} />
      <PanelSection title="Environment">
        <EnvironmentCard session={p.session} models={p.models} changes={p.changes} />
      </PanelSection>
      <ContextSection tokens={p.contextTokens} />
      <PanelSection title="Plan">
        {plan ? <PlanSummary plan={plan} onOpen={() => setPlanOpen(true)} /> : <PanelCard><PanelRow icon="map" label="No plan yet" muted /></PanelCard>}
      </PanelSection>
      <PanelSection title="Changes">
        <PanelCard><ChangesRow changes={p.changes} onClick={p.onChanges} /></PanelCard>
      </PanelSection>
      <PanelSection title="Tasks">
        <PanelCard><PanelRow icon="queue" label={runningTasks > 0 ? `${runningTasks} running` : "None running"} muted={runningTasks === 0} testid="agent_tasks_row" onClick={p.onTasks} /></PanelCard>
      </PanelSection>
      <PanelSection title="Outputs">
        <PanelCard><Outputs outputs={outputs} onNavigate={p.onNavigate} /></PanelCard>
      </PanelSection>
      <PanelSection title="Connectors">
        <PanelCard><Connectors connectors={connectors} /></PanelCard>
      </PanelSection>
    </div>
  );
}

function NowCard({ session, persona, items }: { session: ChatViewSession; persona: PersonaRef; items: FeedItem[] }): ReactElement {
  const state = session.state as SessionState;
  const busy = state === "running" || state === "waiting_permission";
  const recent = [...items].reverse();
  const tool = busy ? recent.find((i) => i.kind === "tool" && !i.tool?.done) : undefined;
  const last = recent.find((i) => (i.kind === "text" || (i.kind === "user" && !i.from)) && i.text.trim() !== "");
  const message = state === "queued" ? "Starts when a slot frees up" : plainPreview(last?.text ?? "") || "No messages yet";
  return (
    <div className="panel-card panel-now" data-testid="agent_now">
      <Mascot {...personaLook(persona)} state={listMascot(state)} size={40} />
      <div className="panel-now__body">
        <div className="panel-now__title">{persona.name} · {stateTitle(state)}</div>
        {tool && <div className="panel-now__tool">{tool.text}</div>}
        <div className="panel-now__message">{message}</div>
      </div>
    </div>
  );
}

function EnvironmentCard({ session, models, changes }: { session: ChatViewSession; models: ModelOption[]; changes: WorkspaceChanges | null }): ReactElement {
  const none = isNoEnvironment(session.projectDir);
  const model = modelLabel(session.model ?? "opus", models);
  return (
    <PanelCard>
      <PanelRow icon="folder" label={folderLabel(session.projectDir)} detail={none ? undefined : session.projectDir} muted={none} />
      {changes?.isGit && !none && (
        <PanelRow icon="branch" label={changes.branch ?? "Detached HEAD"} trailing={changes.worktree ? <span className="panel-row__time">Worktree</span> : undefined} />
      )}
      <PanelRow
        icon="layers"
        label={session.effort ? `${model} · ${effortLabel(session.effort)}` : model}
        trailing={<span className="panel-row__time">{modeLabel(session.permissionMode ?? "default")}</span>}
      />
    </PanelCard>
  );
}

function ContextSection({ tokens }: { tokens: number }): ReactElement {
  if (tokens === 0) {
    return (
      <PanelSection title="Context">
        <PanelCard><PanelRow icon="book" label="Measured when the first turn ends" muted /></PanelCard>
      </PanelSection>
    );
  }
  const pct = Math.min(100, Math.floor((tokens * 100) / CONTEXT_WINDOW_TOKENS));
  return (
    <PanelSection title="Context" trailing={`${Math.round(tokens / 1000)}k / ${CONTEXT_WINDOW_TOKENS / 1000}k tokens`}>
      <div className="panel-card panel-context" data-testid="agent_context">
        <span className="panel-context__pct">{pct} %</span>
        <span className="panel-context__track" role="progressbar" aria-label="Context used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <span className="panel-context__fill" data-warn={pct > 80} style={{ width: `${Math.max(1, pct)}%` }} />
        </span>
      </div>
    </PanelSection>
  );
}

function ChangesRow({ changes, onClick }: { changes: WorkspaceChanges | null; onClick: () => void }): ReactElement {
  const files = changes?.files ?? [];
  const sum = (k: "added" | "removed") => files.reduce((n, f) => n + f[k], 0);
  const label = !changes ? "See changes" : !changes.isGit ? "Not a git repository" : files.length === 0 ? "No uncommitted changes" : filesLabel(files.length);
  return (
    <PanelRow
      icon="diff"
      label={label}
      muted={files.length === 0}
      testid="agent_changes_row"
      trailing={files.length > 0 ? <DiffStats added={sum("added")} removed={sum("removed")} /> : undefined}
      onClick={onClick}
    />
  );
}

function Outputs({ outputs, onNavigate }: { outputs: Artifact[]; onNavigate: (path: string) => void }): ReactElement {
  if (outputs.length === 0) return <PanelRow icon="image" label="No outputs yet" muted testid="agent_outputs_empty" />;
  return (
    <>
      {outputs.map((a) => (
        <PanelRow key={a.name} icon="image" label={a.title} trailing={<span className="panel-row__time">v{a.latest}</span>} testid={`agent_output_${a.name}`} onClick={() => onNavigate(viewerPath(a))} />
      ))}
    </>
  );
}

/** El servidor de un plugin sale por su nombre: `plugin:slack:slack` → `slack`. */
export function connectorLabel(name: string): string {
  return name.startsWith("plugin:") ? name.slice(name.lastIndexOf(":") + 1) : name;
}

/** Estado del runtime como texto y tono; uno desconocido sale tal cual. */
export function connectorStatus(status: string): { text: string; tone: Tone } {
  switch (status) {
    case "connected": return { text: "Connected", tone: "ok" };
    case "failed": return { text: "Failed", tone: "err" };
    case "needs-auth": return { text: "Needs sign-in", tone: "warn" };
    case "pending": return { text: "Connecting…", tone: "neutral" };
    case "disabled": return { text: "Off", tone: "neutral" };
    default: return { text: status, tone: "neutral" };
  }
}

function Connectors({ connectors }: { connectors: McpConnector[] }): ReactElement {
  if (connectors.length === 0) return <PanelRow icon="plug" label="Listed when the session starts" muted testid="agent_connectors_empty" />;
  return (
    <>
      {connectors.map((c) => {
        const s = connectorStatus(c.status);
        return <PanelRow key={c.name} icon="plug" label={connectorLabel(c.name)} trailing={<Chip text={s.text} tone={s.tone} size="small" />} testid={`agent_connector_${c.name}`} />;
      })}
    </>
  );
}
