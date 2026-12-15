// Pie del compositor (ComposerFooter.kt, pie-del-compositor.md,
// menu-modelo-elegido.md): a la izquierda el entorno con iconos (`env_folder`,
// `env_branch`, `env_worktree`; «No environment» en gris), a la derecha el
// modelo en negrita con el esfuerzo apagado, el modo en color y el anillo de
// uso. Menús propios (sin <select>); el de modelos abre en el elegido.
import { useEffect, useRef, useState, type ReactElement } from "react";
import { Icon } from "../kit/Icon.tsx";
import { Menu, MenuOption } from "../kit/Menu.tsx";
import { environmentLabel, effortLabel, modeLabel, modelLabel, modelGroupKey, providerLabel } from "./chatModel.ts";
import type { ModelOption, Quota, RuntimeUsage, WorkspaceChanges } from "./chatTypes.ts";

const CLAUDE_MODES = ["auto", "default", "acceptEdits", "plan"];
const OPENCODE_MODES = ["default", "plan", "auto"];

export function EnvChip({ changes, compact }: { changes: WorkspaceChanges | null; compact: boolean }): ReactElement {
  const l = environmentLabel(changes);
  return (
    <span data-testid="env_chip" className={l.empty ? "chat-env chat-env--empty" : "chat-env"} title={l.branch ? `${l.folder} · ${l.branch}` : l.folder}>
      <span data-testid="env_folder" className="chat-env__part" aria-label={l.folder}>
        <Icon name="folder" size={16} />
        {!compact && <span>{l.folder}</span>}
      </span>
      {l.branch && (
        <span data-testid="env_branch" className="chat-env__part" aria-label={l.branch}>
          <Icon name="branch" size={16} />
          {!compact && <span>{l.branch}</span>}
        </span>
      )}
      {l.worktree && (
        <span data-testid="env_worktree" className="chat-env__part" title="Worktree" aria-label="Worktree">
          <Icon name="layers" size={16} />
        </span>
      )}
    </span>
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
  const efforts = own.find((m) => m.value === settings.model)?.efforts ?? [];
  const groups = new Map<string, ModelOption[]>();
  for (const m of own) {
    const g = modelGroupKey(m.value, runtime);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(m);
  }
  const close = () => {
    setOpen(false);
    setEffortPage(false);
  };
  // El menú se abre ya desplazado hasta el elegido, que se ve marcado.
  useEffect(() => {
    if (open) chosen.current?.scrollIntoView({ block: "center" });
  }, [open, effortPage]);

  return (
    <span className="chat-footer__menu" data-menu-host="">
      <button type="button" data-testid="model_menu" className="chat-model" aria-label="Model and effort" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>
        <strong>{modelLabel(settings.model, models)}</strong>
        {settings.effort && <span className="chat-model__effort"> {effortLabel(settings.effort)}</span>}
      </button>
      {!effortPage ? (
        <Menu open={open} onClose={close} label="Model and effort" align="end">
          <div data-testid="model_menu_popup" className="chat-model__popup">
            <button type="button" role="option" aria-selected={false} data-testid="effort_row" className="kit-menu__option" onClick={() => setEffortPage(true)}>
              <span className="kit-menu__text">
                <span className="kit-menu__label">Effort</span>
                <span className="kit-menu__desc">{effortLabel(settings.effort)}</span>
              </span>
              <Icon name="chevron-right" size={14} />
            </button>
            {[...groups].map(([g, list]) => (
              <div key={g} data-testid={`model_group_${g}`}>
                <div className="kit-menu__title">{providerLabel(g)}</div>
                {list.map((m) => (
                  <div key={m.value} ref={m.value === settings.model ? chosen : undefined}>
                    <MenuOption
                      label={m.displayName}
                      selected={m.value === settings.model}
                      testid={m.value === settings.model ? "model_option_chosen" : "model_option"}
                      onSelect={() => {
                        onChange(m.value, settings.effort && m.efforts.includes(settings.effort) ? settings.effort : null);
                        close();
                      }}
                    />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </Menu>
      ) : (
        <Menu open={open} onClose={close} label="Effort" align="end">
          <div data-testid="effort_menu">
            {[null, ...efforts].map((e) => (
              <div key={e ?? "default"} ref={settings.effort === e ? chosen : undefined}>
                <MenuOption
                  label={e === null ? "Agent default" : effortLabel(e)}
                  selected={settings.effort === e}
                  testid={settings.effort === e ? "effort_option_chosen" : "effort_option"}
                  onSelect={() => {
                    onChange(settings.model, e);
                    close();
                  }}
                />
              </div>
            ))}
          </div>
        </Menu>
      )}
    </span>
  );
}

function ModeMenu({ mode, modes, onChange }: { mode: string; modes: string[]; onChange: (m: string) => void }): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <span className="chat-footer__menu" data-testid="mode_select" data-menu-host="">
      <button type="button" className="chat-mode" data-testid="mode_label" aria-label={`Permission mode: ${modeLabel(mode)}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {modeLabel(mode)}
      </button>
      <Menu open={open} onClose={() => setOpen(false)} label="Permission mode" align="end">
        {modes.map((m) => (
          <MenuOption
            key={m}
            label={modeLabel(m)}
            selected={m === mode}
            testid={`mode_option_${m}`}
            onSelect={() => {
              setOpen(false);
              onChange(m);
            }}
          />
        ))}
      </Menu>
    </span>
  );
}

export function usagePercent(quota: Quota | null, usage: RuntimeUsage | null): number {
  if (quota?.fiveHour) return Math.round(quota.fiveHour.utilization * 100);
  if (usage) return Math.round((usage.fiveHour.tokens / 200_000) * 100);
  return 0;
}

/** Anillo de uso (UsageRing.kt): pista apagada y arco con lo gastado del límite de 5 h. */
export function UsageRing({ quota, usage }: { quota: Quota | null; usage: RuntimeUsage | null }): ReactElement {
  const pct = usagePercent(quota, usage);
  const r = 9;
  const c = 2 * Math.PI * r;
  const arc = Math.max(0, Math.min(100, pct)) / 100;
  return (
    <span data-testid="usage_ring" className="chat-ring" data-tone={pct >= 90 ? "err" : pct >= 75 ? "warn" : "ok"} title={`Plan usage: ${pct}% of the 5-hour limit`} role="img" aria-label={`Plan usage: ${pct}%`}>
      <svg width={24} height={24} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx={12} cy={12} r={r} className="chat-ring__track" />
        <circle cx={12} cy={12} r={r} className="chat-ring__arc" strokeDasharray={`${arc * c} ${c}`} transform="rotate(-90 12 12)" />
      </svg>
      <span className="chat-ring__pct">{pct}%</span>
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
  showEnv = true,
}: {
  /** La sesión nueva elige el entorno arriba: su pie no lo repite (NewChatScreen.kt). */
  showEnv?: boolean;
  changes: WorkspaceChanges | null;
  compact: boolean;
  settings: { model: string; effort: string | null; permissionMode: string };
  models: ModelOption[];
  runtime: string;
  quota: Quota | null;
  usage: RuntimeUsage | null;
  onChange: (s: { model?: string; effort?: string | null; permissionMode?: string }) => void;
}): ReactElement {
  return (
    <footer data-testid="composer_footer" className="chat-footer">
      {showEnv && <EnvChip changes={changes} compact={compact} />}
      <span className="chat-footer__spacer" />
      <ModelPicker settings={settings} models={models} runtime={runtime} onChange={(model, effort) => onChange({ model, effort })} />
      <ModeMenu mode={settings.permissionMode} modes={runtime === "opencode" ? OPENCODE_MODES : CLAUDE_MODES} onChange={(m) => onChange({ permissionMode: m })} />
      <UsageRing quota={quota} usage={usage} />
    </footer>
  );
}
