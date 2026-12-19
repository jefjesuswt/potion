// Lista de comandos en segundo plano de la sesión (BackgroundTasksSection de Compose congelado).
import type { ReactElement } from "react";
import "./terminal.css";
import { Icon } from "../kit/Icon.tsx";
import { PanelCard, PanelSection } from "../panel/PanelSection.tsx";
import { ago } from "../sessions/types.ts";
import { isRunning, shownCommands, COMMAND_STATUS, type BackgroundCommand } from "./commands.ts";

export function BackgroundCommands({ commands, now, onOpen }: { commands: BackgroundCommand[]; now: number; onOpen: (commandId: string) => void }): ReactElement | null {
  if (commands.length === 0) return null;
  return (
    <div className="commands" data-testid="background_commands">
      <PanelSection title="Background commands" trailing={`${commands.filter(isRunning).length} running`}>
        <PanelCard>
          {shownCommands(commands).map((c) => {
            const s = COMMAND_STATUS[c.status];
            return (
              <button key={c.commandId} type="button" className="panel-row" data-testid={`command:${c.commandId}`} data-status={c.status} onClick={() => onOpen(c.commandId)}>
                <span className={`commands__dot commands__dot--${s.tone}`} aria-hidden="true" />
                <span className="panel-row__body">
                  <span className="panel-row__label commands__command">{c.description}</span>
                  <span className="panel-row__detail">{s.label} · {ago(c.endedAt ?? c.startedAt, now)}</span>
                </span>
                <Icon name="chevron-right" size={16} />
              </button>
            );
          })}
        </PanelCard>
      </PanelSection>
    </div>
  );
}
