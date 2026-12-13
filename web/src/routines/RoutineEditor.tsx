// Editor de una rutina (rutinas.md, estado 7; RoutineEditor.kt): Basics,
// Schedule, What it does, Access y Missed runs and result. Sin interruptor de
// activa: una rutina nueva nace activa y se pausa desde su tarjeta. En el móvil
// es una hoja inferior; desde 840 px, un panel a la derecha (lo decide el CSS).
import { useEffect, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { Button } from "../kit/Button.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { SegmentChip } from "../kit/SegmentChip.tsx";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { personaLook } from "../kit/mascot/look.ts";
import type { PersonaInfo } from "../sessions/types.ts";
import { LabeledField, SettingSwitch } from "../kit/Page.tsx";
import { isTimeZone, nextCronRuns } from "./cronPreview.ts";
import {
  buildDraft,
  DEFAULT_CRON,
  fieldsOf,
  previewSchedule,
  SCHEDULE_KINDS,
  withCommand,
  withoutCommand,
  type RoutineFields,
} from "./routineForm.ts";
import { cronOf, describeSchedule, formatLocalDay, WEEK_DAYS } from "./routineText.ts";
import type { RoutineDraft, RoutineMissedRuns, RoutineNotify } from "./types.ts";

function Section({ title, testid, children }: { title: string; testid: string; children: ReactNode }): ReactElement {
  return (
    <section className="rt-ed-section" data-testid={testid}>
      <span className="rt-ed-section__title">{title}</span>
      {children}
    </section>
  );
}

const folderName = (p: string): string => p.replace(/\/+$/, "").split("/").pop() || p;

export function RoutineEditor({
  draft,
  personas,
  recentFolders,
  hubError,
  onSave,
  onDelete,
  onDismiss,
}: {
  draft: RoutineDraft;
  personas: PersonaInfo[];
  recentFolders: string[];
  hubError: string | null;
  onSave: (d: RoutineDraft) => void;
  onDelete: (id: string) => void;
  onDismiss: () => void;
}): ReactElement {
  const [f, setF] = useState<RoutineFields>(() => fieldsOf(draft));
  const [invalid, setInvalid] = useState<string | null>(null);
  const [command, setCommand] = useState("");
  const now = useMemo(() => Date.now(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onDismiss();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDismiss]);
  const set = (patch: Partial<RoutineFields>): void => setF((x) => ({ ...x, ...patch }));
  const preview = previewSchedule(f, now);
  const cron = cronOf(preview);
  // Una zona mal escrita no es un cron mal escrito: se avisa aparte y la vista
  // previa sigue en la hora del dispositivo.
  const zoneOk = isTimeZone(f.timezone);
  const zone = zoneOk ? f.timezone.trim() || null : null;
  const nextRuns = f.kind === "cron" ? nextCronRuns(f.cron || DEFAULT_CRON, now, 3, zone) : null;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const error = invalid ?? hubError;
  const save = (): void => {
    const r = buildDraft(f);
    if (r.ok) {
      setInvalid(null);
      onSave(r.draft);
    } else setInvalid(r.error);
  };
  const addCommand = (): void => {
    set({ access: withCommand(f, command).access });
    setCommand("");
  };

  return (
    <div className="rt-editor-host" data-testid="routine_editor_host">
      <div className="rt-editor-backdrop" onClick={onDismiss} />
      <aside className="rt-editor" data-testid="routine_editor" role="dialog" aria-label={draft.id ? "Edit routine" : "New routine"}>
        <div className="rt-editor__head">
          <span className="rt-editor__title">{draft.id ? "Edit routine" : "New routine"}</span>
          <IconButton label="Close" size={32} testid="routine_editor_close" onClick={onDismiss}>
            <Icon name="close" size={16} />
          </IconButton>
        </div>
        <div className="rt-editor__body">
          <Section title="Basics" testid="routine_basics">
            <LabeledField label="Name" value={f.name} placeholder="Routine name" testid="routine_name" onChange={(v) => set({ name: v })} />
            <div className="rt-ed-group">
              <span className="kit-field__label">Persona</span>
              <div className="rt-chips">
                {personas.map((p) => (
                  <SegmentChip
                    key={p.id}
                    text={p.name}
                    variant="outline"
                    selected={f.personaId === p.id}
                    testid={`routine_persona_${p.id}`}
                    leading={<Mascot {...personaLook(p)} state="idle" size={18} />}
                    onClick={() => set({ personaId: p.id })}
                  />
                ))}
              </div>
            </div>
            <div className="rt-ed-group">
              <LabeledField
                label="Project folder (empty = no environment)"
                value={f.projectDir}
                placeholder="/path/to/project"
                testid="routine_project"
                onChange={(v) => set({ projectDir: v })}
              />
              {recentFolders.length > 0 && (
                <div className="rt-chips">
                  {recentFolders.slice(0, 4).map((dir) => (
                    <SegmentChip key={dir} text={folderName(dir)} variant="soft" selected={f.projectDir === dir} onClick={() => set({ projectDir: dir })} />
                  ))}
                </div>
              )}
            </div>
          </Section>

          <Section title="Schedule" testid="routine_schedule_editor">
            <div className="rt-chips" role="tablist" aria-label="Schedule kind">
              {SCHEDULE_KINDS.map((k) => (
                <SegmentChip
                  key={k.kind}
                  role="tab"
                  text={k.label}
                  variant="outline"
                  selected={f.kind === k.kind}
                  testid={`routine_kind_${k.kind}`}
                  onClick={() => set({ kind: k.kind })}
                />
              ))}
            </div>
            {f.kind === "weekly" && (
              <div className="rt-chips">
                {WEEK_DAYS.map((d, i) => (
                  <SegmentChip key={d} text={d} variant="soft" selected={f.dayOfWeek === i} testid={`routine_day_${i}`} onClick={() => set({ dayOfWeek: i })} />
                ))}
              </div>
            )}
            {(f.kind === "daily" || f.kind === "weekly") && (
              <div className="rt-ed-row">
                <LabeledField label="Hour" value={f.hour} inputMode="numeric" className="rt-field--short" testid="routine_hour" onChange={(v) => set({ hour: v })} />
                <LabeledField label="Minute" value={f.minute} inputMode="numeric" className="rt-field--short" testid="routine_minute" onChange={(v) => set({ minute: v })} />
              </div>
            )}
            {f.kind === "interval" && (
              <LabeledField label="Every N minutes" value={f.every} inputMode="numeric" className="rt-field--mid" testid="routine_every" onChange={(v) => set({ every: v })} />
            )}
            {f.kind === "cron" && (
              <div className="rt-ed-group rt-ed-group--tight">
                <LabeledField
                  className="rt-field--mono"
                  label="Cron expression (minute hour day month weekday)"
                  value={f.cron}
                  placeholder={DEFAULT_CRON}
                 
                  testid="routine_cron"
                  onChange={(v) => set({ cron: v })}
                />
                <span className="rt-hint">The hub checks it when you save.</span>
              </div>
            )}
            {f.kind === "once" && (
              <LabeledField
                label="Date and time (YYYY-MM-DD HH:MM)"
                value={f.once}
                placeholder="2026-12-04 10:00"
                testid="routine_once"
                onChange={(v) => set({ once: v })}
              />
            )}
            <div className="rt-preview" data-testid="routine_schedule_preview">
              <span className="rt-preview__text">{describeSchedule(preview)}</span>
              {cron && <span className="rt-line rt-line--muted rt-mono">{cron}</span>}
              {nextRuns && nextRuns.length > 0 && (
                <span className="rt-preview__next" data-testid="routine_cron_next">
                  {nextRuns.map((t) => (
                    <span key={t} className="rt-line rt-line--muted">
                      {formatLocalDay(t)}
                      {zone ? " · your time" : ""}
                    </span>
                  ))}
                </span>
              )}
              {f.kind === "cron" && nextRuns === null && <span className="rt-line rt-line--warn">This doesn't look like a cron expression.</span>}
            </div>
            <LabeledField
              label="Time zone (empty = the hub's)"
              value={f.timezone}
              placeholder="Hub's time zone"
              testid="routine_timezone"
              onChange={(v) => set({ timezone: v })}
            />
            {!zoneOk && (
              <span className="rt-line rt-line--warn" data-testid="routine_timezone_warning">
                Unknown time zone. Use an IANA name like America/Caracas.
              </span>
            )}
          </Section>

          <Section title="What it does" testid="routine_does">
            <LabeledField value={f.prompt} placeholder="What the routine should do" lines={4} testid="routine_prompt" onChange={(v) => set({ prompt: v })} />
          </Section>

          <Section title="Access" testid="routine_access_editor">
            <span className="rt-hint">
              A routine runs with nobody watching. It can always read; anything else it isn't allowed here is refused, and it says so in its summary.
            </span>
            <label className="rt-ed-switch">
              <SettingSwitch checked={f.access.edits} label="Edit files" testid="routine_access_edits" onChange={(v) => set({ access: { ...f.access, edits: v } })} />
              Edit files
            </label>
            <label className="rt-ed-switch">
              <SettingSwitch checked={f.access.web} label="Use the web" testid="routine_access_web" onChange={(v) => set({ access: { ...f.access, web: v } })} />
              Use the web
            </label>
            <span className="kit-field__label">Commands it can run</span>
            {f.access.commands.length > 0 && (
              <div className="rt-chips">
                {f.access.commands.map((c, i) => (
                  <button
                    key={c}
                    type="button"
                    className="rt-tag rt-tag--remove rt-mono"
                    data-testid={`routine_command_remove_${i}`}
                    aria-label={`Remove ${c}`}
                    onClick={() => set({ access: withoutCommand(f, i).access })}
                  >
                    {c}
                    <Icon name="close" size={12} />
                  </button>
                ))}
              </div>
            )}
            <div className="rt-ed-row rt-ed-row--end">
              <LabeledField value={command} placeholder="git status" className="rt-field--mono rt-field--grow" testid="routine_command" onChange={setCommand} />
              <Button variant="secondary" testid="routine_command_add" onClick={addCommand}>
                Add
              </Button>
            </div>
          </Section>

          <Section title="Missed runs and result" testid="routine_delivery_editor">
            <span className="kit-field__label">If the hub was off when it was due</span>
            <div className="rt-chips">
              {(
                [
                  ["run_once", "Run once on wake"],
                  ["skip", "Skip"],
                ] as Array<[RoutineMissedRuns, string]>
              ).map(([m, label]) => (
                <SegmentChip key={m} text={label} variant="outline" selected={f.missedRuns === m} testid={`routine_missed_${m}`} onClick={() => set({ missedRuns: m })} />
              ))}
            </div>
            <span className="kit-field__label">Notify me when it finishes</span>
            <div className="rt-chips">
              {(
                [
                  ["on_failure", "On failure"],
                  ["always", "Always"],
                  ["never", "Never"],
                ] as Array<[RoutineNotify, string]>
              ).map(([n, label]) => (
                <SegmentChip key={n} text={label} variant="outline" selected={f.notify === n} testid={`routine_notify_${n}`} onClick={() => set({ notify: n })} />
              ))}
            </div>
          </Section>
        </div>
        {error && (
          <p className="rt-editor__error" role="alert" data-testid="routine_editor_error">
            {error}
          </p>
        )}
        <div className="rt-editor__foot">
          {/* Borrar pide un segundo toque: la rutina y su historial no se recuperan. */}
          {draft.id &&
            (confirmDelete ? (
              <>
                <Button variant="danger" testid="routine_delete_confirm" onClick={() => onDelete(draft.id!)}>
                  Delete routine
                </Button>
                <Button variant="ghost" testid="routine_delete_keep" onClick={() => setConfirmDelete(false)}>
                  Keep
                </Button>
              </>
            ) : (
              <Button variant="secondary" testid="routine_delete" onClick={() => setConfirmDelete(true)}>
                Delete
              </Button>
            ))}
          <span className="rt-editor__spacer" />
          {!confirmDelete && (
            <Button variant="secondary" testid="routine_editor_cancel" onClick={onDismiss}>
              Cancel
            </Button>
          )}
          {!confirmDelete && (
            <Button variant="primary" testid="routine_save" onClick={save}>
              Save
            </Button>
          )}
        </div>
      </aside>
    </div>
  );
}
