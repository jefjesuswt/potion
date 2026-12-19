// Panel del agente (PanelContent.kt): las mismas pestañas en una hoja inferior
// o, con sitio, en una columna a la derecha del chat. Una pestaña nueva se añade
// en TABS y en el cuerpo.
import type { ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import "./panel.css";
import { BrowserView } from "../browser/BrowserView.tsx";
import type { ChangesState } from "../chat/useWorkspaceChanges.ts";
import { Icon, type IconName } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { Sheet } from "../kit/Sheet.tsx";
import { Tabs } from "../kit/Tabs.tsx";
import { AgentTab, type AgentTabProps } from "./AgentTab.tsx";
import { ChangesTab } from "./ChangesTab.tsx";
import { EnvironmentTab } from "./EnvironmentTab.tsx";
import { TerminalTab } from "./TerminalTab.tsx";
import { useKeyboardInset } from "./useKeyboardInset.ts";
import { usePanelData } from "./usePanelData.ts";
import { useWide } from "./useWide.ts";

export type PanelTab = "agent" | "terminal" | "changes" | "environment" | "browser";

/** Pestañas que llenan el alto y se desplazan por dentro. */
const FILL = new Set<PanelTab>(["terminal", "browser"]);
const TABS: Array<{ id: PanelTab; label: string; icon: IconName; testid: string }> = [
  { id: "agent", label: "Agent", icon: "monitor", testid: "panel_tab_agent" },
  { id: "terminal", label: "Terminal", icon: "terminal", testid: "panel_tab_terminal" },
  { id: "changes", label: "Changes", icon: "diff", testid: "panel_tab_changes" },
  { id: "environment", label: "Environment", icon: "layers", testid: "panel_tab_environment" },
  { id: "browser", label: "Browser", icon: "globe", testid: "panel_tab_browser" },
];

export function AgentPanel({
  tab,
  onTab,
  onClose,
  changes,
  ...subject
}: {
  tab: PanelTab;
  onTab: (t: PanelTab) => void;
  onClose: () => void;
  changes: ChangesState;
} & Omit<AgentTabProps, "data" | "changes" | "onChanges" | "onCommands" | "onEnvironment" | "onNavigate">): ReactElement {
  const wide = useWide();
  useKeyboardInset();
  const navigate = useNavigate();
  const { session } = subject;
  const data = usePanelData(session.id, session.projectDir);
  const title = `${subject.persona.name}'s session`;
  const tabs = <Tabs tabs={TABS} selected={tab} onSelect={(t) => onTab(t as PanelTab)} testid="panel_tabs" className="panel-tabs" />;
  const body = (
    <div className={FILL.has(tab) ? "panel-body panel-body--fill" : "panel-body"} role="tabpanel" key={`${session.id}:${tab}`}>
      {tab === "agent" ? (
        <AgentTab {...subject} data={data} changes={changes.changes} onChanges={() => onTab("changes")} onCommands={() => onTab("terminal")} onEnvironment={() => onTab("environment")} onNavigate={navigate} />
      ) : tab === "changes" ? (
        <ChangesTab sessionId={session.id} state={changes} />
      ) : tab === "environment" ? (
        <EnvironmentTab {...subject} changes={changes.changes} changesFailed={changes.failed} onNavigate={navigate} />
      ) : tab === "browser" ? (
        <BrowserView projectDir={session.projectDir} />
      ) : (
        <TerminalTab commands={data.commands} wide={wide} />
      )}
    </div>
  );
  if (!wide) {
    return (
      <Sheet title={title} onDismiss={onClose} testid="agent_panel_sheet" className="panel-sheet">
        {tabs}
        {body}
      </Sheet>
    );
  }
  return (
    <aside className="panel-side" data-testid="agent_panel" aria-label={title}>
      <div className="panel-side__head">
        {tabs}
        <IconButton label="Close panel" testid="agent_panel_close" size={38} onClick={onClose}>
          <Icon name="close" size={18} />
        </IconButton>
      </div>
      {body}
    </aside>
  );
}
