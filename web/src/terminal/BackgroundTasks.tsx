// Lista de tareas en segundo plano de la sesión (BackgroundTasksSection de Compose).
import type { ReactElement } from "react";
import "./terminal.css";
import { Icon } from "../kit/Icon.tsx";
import { PanelCard, PanelSection } from "../panel/PanelSection.tsx";
import { ago } from "../sessions/types.ts";
import { isRunning, shownTasks, TASK_STATUS, type BackgroundTask } from "./tasks.ts";

export function BackgroundTasks({ tasks, now, onOpen }: { tasks: BackgroundTask[]; now: number; onOpen: (taskId: string) => void }): ReactElement | null {
  if (tasks.length === 0) return null;
  return (
    <div className="tasks" data-testid="background_tasks">
      <PanelSection title="Background tasks" trailing={`${tasks.filter(isRunning).length} running`}>
        <PanelCard>
          {shownTasks(tasks).map((t) => {
            const s = TASK_STATUS[t.status];
            return (
              <button key={t.taskId} type="button" className="panel-row" data-testid={`task:${t.taskId}`} data-status={t.status} onClick={() => onOpen(t.taskId)}>
                <span className={`tasks__dot tasks__dot--${s.tone}`} aria-hidden="true" />
                <span className="panel-row__body">
                  <span className="panel-row__label tasks__command">{t.description}</span>
                  <span className="panel-row__detail">{s.label} · {ago(t.endedAt ?? t.startedAt, now)}</span>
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
