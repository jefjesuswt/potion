// Pie del compositor (pie-del-compositor.md + menu-modelo-elegido.md): a la
// izquierda el entorno (`env_folder` / `env_branch` / `env_worktree`, estado 4
// «No environment» gris), a la derecha «Model and effort», modo y anillo de
// uso. El menú se abre ya desplazado hasta el elegido (estado 2).
import { useEffect, useRef, useState, type ReactElement } from "react";
import { Chip } from "../kit/Chip.tsx";
import { ListRow } from "../kit/ListRow.tsx";
import { environmentLabel, effortLabel, modeLabel, modelLabel, modelGroupKey, providerLabel } from "./chatModel.ts";
import type { ModelOption, Quota, RuntimeUsage, WorkspaceChanges } from "./chatTypes.ts";

const CLAUDE_MODES = ["auto", "default", "acceptEdits", "plan"];
const OPENCODE_MODES = ["default", "plan", "auto"];

export function EnvChip({ changes, compact }: { changes: WorkspaceChanges | null; compact: boolean }): ReactElement {
  const l = environmentLabel(changes);
  return (
    <span data-testid="env_chip" className="chat-env" title={l.branch ? `${l.folder} · ${l.branch}` : l.folder}>
      <span data-testid="env_folder">📁{compact ? "" : l.folder}</span>
      {l.branch && <span data-testid="env_branch">⑂{compact ? "" : l.branch}</span>}
      {l.worktree && (
        <span data-testid="env_worktree" title="Worktree">
          ⑂
        </span>
      )}
    </span>
  );
}

function EffortMenu({ efforts, current, onPick }: { efforts: string[]; current: string | null; onPick: (e: string | null) => void }): ReactElement {
  return (
    <div data-testid="effort_menu">
      {[null, ...efforts].map((e) => (
        <ListRow
          key={e ?? "default"}
          title={e === null ? "Persona default" : effortLabel(e)}
          selected={current === e}
          testid={current === e ? "effort_option_chosen" : "effort_option"}
          onClick={() => onPick(e)}
        />
      ))}
    </div>
  );
}

export function ModelPicker({
  settings,
  models,
  runtime,
  onChange,
}: {
  settings: { model: string; effort: string | null };
  models: ModelOption[];
  runtime: string;
  onChange: (model: string, effort: string | null) => void;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const [effortPage, setEffortPage] = useState(false);
  const chosen = useRef<HTMLDivElement>(null);
  const own = models.filter((m) => !m.runtime || m.runtime === runtime);
  const cur = own.find((m) => m.value === settings.model);
  const efforts = cur?.efforts ?? [];
  const groups = new Map<string, ModelOption[]>();
  for (const m of own) {
    const g = modelGroupKey(m.value, runtime);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(m);
  }

  // El menú se abre ya desplazado hasta el elegido, que se ve marcado.
  useEffect(() => {
    if (open) chosen.current?.scrollIntoView({ block: "center" });
  }, [open, effortPage ]);

  return (
    <span>
      <button type="button" data-testid="model_menu" className="chat-model" aria-label="Model and effort" onClick={() => { setOpen(!open); setEffortPage(false); }}>
        {modelLabel(settings.model, models)} {effortLabel(settings.effort)}
      </button>
      {open && !effortPage && (
        <div data-testid="model_menu_popup">
          <button type="button" data-testid="effort_row" onClick={() => setEffortPage(true)}>
            Esfuerzo › {effortLabel(settings.effort)}
          </button>
          {[...groups].map(([g, list]) => (
            <div key={g} data-testid={`model_group_${g}`}>
              <span>{providerLabel(g)}</span>
              {list.map((m) => (
                <div key={m.value} ref={m.value === settings.model ? chosen : undefined}>
                  <ListRow
                    title={m.displayName}
                    selected={m.value === settings.model}
                    testid={m.value === settings.model ? "model_option_chosen" : "model_option"}
                    onClick={() => {
                      onChange(m.value, settings.effort && m.efforts.includes(settings.effort) ? settings.effort : null);
                      setOpen(false);
                    }}
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {open && effortPage && (
        <EffortMenu
          efforts={efforts}
          current={settings.effort}
          onPick={(e) => {
            onChange(settings.model, e);
            setOpen(false);
            setEffortPage(false);
          }}
        />
      )}
    </span>
  );
}

export function UsageRing({ quota, usage }: { quota: Quota | null; usage: RuntimeUsage | null }): ReactElement {
  const pct = quota?.fiveHour ? Math.round(quota.fiveHour.utilization * 100) : usage ? Math.round((usage.fiveHour.tokens / 200_000) * 100) : 0;
  return (
    <span data-testid="usage_ring" className="chat-ring" title={`Plan usage: ${pct}% of the 5-hour limit`} role="img" aria-label={`Uso del plan: ${pct}%`}>
      ◯{pct}%
    </span>
  );
}

export function ComposerFooter({
  changes,
  compact,
  settings,
  models,
  runtime,
  quota,
  usage,
  onChange,
}: {
  changes: WorkspaceChanges | null;
  compact: boolean;
  settings: { model: string; effort: string | null; permissionMode: string };
  models: ModelOption[];
  runtime: string;
  quota: Quota | null;
  usage: RuntimeUsage | null;
  onChange: (s: { model?: string; effort?: string | null; permissionMode?: string }) => void;
}): ReactElement {
  const modes = runtime === "opencode" ? OPENCODE_MODES : CLAUDE_MODES;
  return (
    <footer data-testid="composer_footer" className="chat-footer">
      <EnvChip changes={changes} compact={compact} />
      <ModelPicker settings={settings} models={models} runtime={runtime} onChange={(model, effort) => onChange({ model, effort })} />
      <label>
        <span data-testid="mode_label" hidden>
          {modeLabel(settings.permissionMode)}
        </span>
        <select data-testid="mode_select" className="chat-mode" value={settings.permissionMode} onChange={(e) => onChange({ permissionMode: e.target.value })}>
          {modes.map((m) => (
            <option key={m} value={m}>
              {modeLabel(m)}
            </option>
          ))}
        </select>
      </label>
      <UsageRing quota={quota} usage={usage} />
      <Chip text="" size="small" testid="footer_spacer" />
    </footer>
  );
}
