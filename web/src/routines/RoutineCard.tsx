// Tarjeta de una rutina (rutinas.md, «La tarjeta»; RoutineCard.kt de Compose):
// quién, cuándo, qué la dispara, qué hace, qué puede tocar y cómo le fue.
import type { ReactElement, ReactNode } from "react";
import { Button } from "../kit/Button.tsx";
import { Chip, type Tone } from "../kit/Chip.tsx";
import { Icon, type IconName } from "../kit/Icon.tsx";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { personaLook } from "../kit/mascot/look.ts";
import { roleLabel } from "../persona/types.ts";
import type { PersonaInfo } from "../sessions/types.ts";
import { SettingSwitch } from "../kit/Page.tsx";
import {
  CARD_STATE_TONE,
  cardState,
  cronOf,
  describeSchedule,
  lastRunLine,
  missedLabel,
  nextLine,
  notifyLabel,
  runStatusLabel,
  whoLine,
} from "./routineText.ts";
import type { Routine, RoutineRunStatus } from "./types.ts";

export function SectionTitle({ icon, title }: { icon: IconName; title: string }): ReactElement {
  return (
    <span className="rt-section-title">
      <Icon name={icon} size={14} />
      {title}
    </span>
  );
}

function Block({ icon, title, testid, children }: { icon: IconName; title: string; testid: string; children: ReactNode }): ReactElement {
  return (
    <div className="rt-block" data-testid={testid}>
      <SectionTitle icon={icon} title={title} />
      {children}
    </div>
  );
}

function Tag({ text, tone = "neutral" }: { text: string; tone?: Tone }): ReactElement {
  if (tone !== "neutral") return <Chip text={text} tone={tone} size="small" testid="routine_access_tag" />;
  return <span className="rt-tag">{text}</span>;
}

const BAR: Record<RoutineRunStatus, string> = {
  success: "rt-bar--ok",
  error: "rt-bar--err",
  running: "rt-bar--running",
  missed: "rt-bar--muted",
  interrupted: "rt-bar--muted",
};

/** Las 10 últimas corridas en barritas, la más reciente a la derecha. */
export function RecentBars({ recent, testid }: { recent: RoutineRunStatus[]; testid?: string }): ReactElement {
  const last = recent[0] ? `Last run: ${runStatusLabel(recent[0])}` : "No runs yet";
  return (
    <span className="rt-bars" data-testid={testid} role="img" aria-label={last}>
      {Array.from({ length: 10 }, (_, k) => {
        const s = recent[9 - k];
        return <span key={k} className={s ? `rt-bar ${BAR[s]}` : "rt-bar"} title={s ? runStatusLabel(s) : undefined} />;
      })}
    </span>
  );
}

export function RoutineCard({
  routine: r,
  persona,
  now,
  onToggle,
  onRunNow,
  onEdit,
  onHistory,
  historyOpen,
}: {
  routine: Routine;
  persona?: PersonaInfo;
  now: number;
  onToggle: (enabled: boolean) => void;
  onRunNow: () => void;
  onEdit: () => void;
  onHistory: () => void;
  historyOpen: boolean;
}): ReactElement {
  const state = cardState(r, now);
  const look = personaLook(persona ?? { id: r.personaId });
  const cron = [cronOf(r.schedule), r.timezone].filter(Boolean).join(" · ");
  return (
    <article className={r.enabled ? "rt-card" : "rt-card rt-card--paused"} data-testid={`routine_item_${r.id}`}>
      <div className="rt-card__head">
        <Mascot {...look} state={state === "Running" ? "running" : "idle"} size={36} label={persona?.name ?? r.personaId} />
        <div className="rt-card__who">
          <span className="rt-card__name">{r.name}</span>
          <span className="rt-card__sub">{whoLine(r, persona, roleLabel)}</span>
        </div>
        {state && <Chip text={state} tone={CARD_STATE_TONE[state]} size="small" testid={`routine_state_${r.id}`} className="rt-state" />}
        <SettingSwitch checked={r.enabled} onChange={onToggle} label={r.enabled ? `Pause ${r.name}` : `Resume ${r.name}`} testid={`routine_toggle_${r.id}`} />
      </div>

      <div className="rt-card__blocks">
        <Block icon="clock" title="Schedule" testid={`routine_schedule_${r.id}`}>
          <span className="rt-line">{describeSchedule(r.schedule)}</span>
          {cron && <span className="rt-line rt-line--muted rt-mono">{cron}</span>}
          <span className={state === "Overdue" ? "rt-line rt-line--warn" : "rt-line rt-line--info"}>{nextLine(r, now)}</span>
        </Block>
        <Block icon="refresh" title="Trigger" testid={`routine_trigger_${r.id}`}>
          <span className="rt-line">On schedule, or by hand</span>
          <span className="rt-line rt-line--muted">{missedLabel(r.missedRuns)}</span>
          <span className="rt-line rt-line--muted">{notifyLabel(r.notify)}</span>
        </Block>
      </div>

      <div className="rt-card__section" data-testid={`routine_prompt_${r.id}`}>
        <SectionTitle icon="file" title="Does" />
        <p className="rt-card__prompt">{r.prompt.trim()}</p>
      </div>

      <div className="rt-card__section" data-testid={`routine_access_${r.id}`}>
        <SectionTitle icon="terminal" title="Can run without asking" />
        <div className="rt-tags">
          {r.access.commands.map((c) => (
            <span key={c} className="rt-tag rt-mono">
              {c}
            </span>
          ))}
          <Tag text="Read files" />
          {r.access.edits ? <Tag text="Edits files" tone="warn" /> : <Tag text="No edits" />}
          {r.access.web && <Tag text="Web" tone="info" />}
        </div>
      </div>

      <div className="rt-card__footer" data-testid={`routine_footer_${r.id}`}>
        <div className="rt-card__last">
          <RecentBars recent={r.recent} testid={`routine_recent_${r.id}`} />
          <span className={state === "Failing" ? "rt-card__last-text rt-card__last-text--err" : "rt-card__last-text"}>{lastRunLine(r, now)}</span>
        </div>
        <div className="rt-card__actions">
          <Button variant="secondary" testid={`routine_run_${r.id}`} onClick={onRunNow}>
            Run now
          </Button>
          <Button variant="secondary" testid={`routine_edit_${r.id}`} onClick={onEdit}>
            Edit
          </Button>
          <Button variant="secondary" testid={`routine_runs_toggle_${r.id}`} aria-expanded={historyOpen} onClick={onHistory}>
            History
          </Button>
        </div>
      </div>
    </article>
  );
}
