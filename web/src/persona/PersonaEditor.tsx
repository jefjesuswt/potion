// Editor de persona (PersonaEditor.kt): mascota grande que cambia al momento,
// nombre centrado, forma o color (uno a la vez), rol, runtime, modelo,
// esfuerzo, modo de permisos, turnos, reglas de herramientas
// (permisos-persona.md), soul.md, MEMORY.md y reflect (memoria-reflect.md 1).
// Pantalla completa con su cabecera y «Save» abajo; `id` ausente = persona nueva.
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { SegmentChip } from "../kit/SegmentChip.tsx";
import { Button } from "../kit/Button.tsx";
import { Select } from "../kit/Menu.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { personaLook } from "../kit/mascot/look.ts";
import { SPEC } from "../kit/mascot/spec.ts";
import { LabeledField, SettingRow, SettingSwitch } from "../kit/Page.tsx";
import { hubRequest } from "../client/hub-request.ts";
import { effortLabel, modeLabel, modelLabel } from "../chat/chatModel.ts";
import type { ModelOption } from "../chat/chatTypes.ts";
import { MEMORY_MAX } from "../settings/learnings.ts";
import { ToolRulesSection } from "./ToolRulesSection.tsx";
import { personaId } from "./toolRules.ts";
import { ROLE_LABEL, RUNTIME_LABEL, type PermissionMode, type PersonaProfile } from "./types.ts";
import "./persona.css";

const MODES: PermissionMode[] = ["default", "acceptEdits", "plan", "auto"];

function newPersona(models: ModelOption[]): PersonaProfile {
  const model = models.find((m) => (m.runtime ?? "claude") === "claude")?.value ?? "sonnet";
  return { id: "", name: "", role: "worker", runtime: "claude", model, color: "ember", shape: "cloud", soul: "", memory: "", maxTurns: 60, tools: { allow: [], deny: [] } };
}

function Group({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <div className="persona-group">
      <span className="persona-group__label">{label}</span>
      <div className="persona-chips">{children}</div>
    </div>
  );
}

function Halo({ selected, label, testid, onClick, children }: { selected: boolean; label: string; testid: string; onClick: () => void; children: ReactNode }): ReactElement {
  return (
    <button type="button" role="radio" aria-checked={selected} aria-label={label} data-testid={testid} className={selected ? "persona-halo persona-halo--on" : "persona-halo"} onClick={onClick}>
      {children}
    </button>
  );
}

function PersonaForm({ start, create, models }: { start: PersonaProfile; create: boolean; models: ModelOption[] }): ReactElement {
  const navigate = useNavigate();
  const [p, setP] = useState(start);
  const [colorTab, setColorTab] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const look = personaLook(p);
  const runtime = p.runtime ?? "claude";
  const runtimeModels = models.filter((m) => (m.runtime ?? "claude") === runtime);
  const efforts = runtimeModels.find((m) => m.value === p.model)?.efforts ?? [];
  const id = create ? personaId(p.name) : p.id;
  const set = (patch: Partial<PersonaProfile>): void => setP((x) => ({ ...x, ...patch }));
  const save = (): void => {
    setSaving(true);
    hubRequest("persona.save", { profile: { ...p, id, name: p.name.trim() }, create })
      .then(() => navigate(`/settings/personas?persona=${id}`))
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to save the persona."))
      .finally(() => setSaving(false));
  };
  const modelOptions = (runtimeModels.length ? runtimeModels : [{ value: p.model, displayName: modelLabel(p.model), efforts: [] }]).map((m) => ({ value: m.value, label: modelLabel(m.value, models) }));
  return (
    <main data-testid="persona_editor" className="settings-page persona-editor">
      <ScreenHeader title={create ? "New persona" : `Edit ${start.name}`} back="/settings/personas" />
      <div className="persona-editor__stage">
        <Mascot shape={look.shape} color={look.color} hat={look.hat} primary={look.primary} size={128} testid="persona_editor_mascot" />
      </div>
      <input className="persona-editor__name" data-testid="persona_name" aria-label="Name" placeholder="Name" value={p.name} onChange={(e) => set({ name: e.target.value })} />
      <div className="persona-chips persona-chips--center">
        <SegmentChip text="Shape" selected={!colorTab} testid="persona_tab_shape" onClick={() => setColorTab(false)} />
        <SegmentChip text="Color" selected={colorTab} testid="persona_tab_color" onClick={() => setColorTab(true)} />
      </div>
      <div className="persona-halos" role="radiogroup" aria-label={colorTab ? "Color" : "Shape"}>
        {colorTab
          ? SPEC.palette.map((c) => (
              <Halo key={c.id} selected={c.id === look.color} label={c.id} testid={`persona_color_${c.id}`} onClick={() => set({ color: c.id })}>
                <span className="persona-swatch" style={{ background: c.hex }} />
              </Halo>
            ))
          : Object.keys(SPEC.shapes).map((s) => (
              <Halo key={s} selected={s === look.shape} label={`Shape ${s}`} testid={`persona_shape_${s}`} onClick={() => set({ shape: s })}>
                <Mascot shape={s} color={look.color} size={34} />
              </Halo>
            ))}
      </div>
      <Group label="Role">
        {Object.entries(ROLE_LABEL).map(([r, label]) => (
          <SegmentChip key={r} text={label} selected={p.role === r} testid={`persona_role_${r}`} onClick={() => set({ role: r })} />
        ))}
      </Group>
      <Group label="Runtime">
        {Object.entries(RUNTIME_LABEL).map(([r, label]) => (
          <SegmentChip
            key={r}
            text={label}
            selected={runtime === r}
            testid={`persona_runtime_${r}`}
            onClick={() => runtime !== r && set({ runtime: r, model: models.find((m) => m.runtime === r)?.value ?? p.model, effort: undefined, agent: undefined })}
          />
        ))}
      </Group>
      <div className="persona-group">
        <span className="persona-group__label">Model</span>
        <Select label="Model" testid="persona_model" className="persona-model" value={p.model} options={modelOptions} onChange={(v) => set({ model: v, effort: undefined })} />
      </div>
      {efforts.length > 0 && (
        <Group label="Effort">
          <SegmentChip text="Model's default" selected={!p.effort} onClick={() => set({ effort: undefined })} />
          {efforts.map((e) => (
            <SegmentChip key={e} text={effortLabel(e)} selected={p.effort === e} onClick={() => set({ effort: e })} />
          ))}
        </Group>
      )}
      <Group label="Permissions">
        {MODES.map((m) => (
          <SegmentChip key={m} text={modeLabel(m)} selected={(p.permissionMode ?? "default") === m} testid={`persona_mode_${m}`} onClick={() => set({ permissionMode: m })} />
        ))}
      </Group>
      {runtime === "opencode" && <LabeledField label="OpenCode agent" value={p.agent ?? ""} placeholder="build, plan, revisor…" onChange={(v) => set({ agent: v.trim() || undefined })} />}
      <LabeledField
        label="Max turns per session"
        value={String(p.maxTurns ?? 60)}
        inputMode="numeric"
        testid="persona_max_turns"
        onChange={(v) => {
          const n = Number.parseInt(v, 10);
          if (n > 0) set({ maxTurns: n });
        }}
      />
      <ToolRulesSection tools={p.tools ?? { allow: [], deny: [] }} onChange={(tools) => set({ tools })} />
      <LabeledField label="Personality (soul.md)" value={p.soul} placeholder="Who they are and how they work" lines={6} testid="persona_soul" onChange={(v) => set({ soul: v })} />
      <LabeledField label="Memory (MEMORY.md)" value={p.memory} placeholder="One line per memory" lines={4} max={MEMORY_MAX} testid="persona_memory" onChange={(v) => set({ memory: v })} />
      <SettingRow label="Learn from sessions" detail="Propose memories when a session ends (you approve them)">
        <SettingSwitch label="Learn from sessions" testid="persona_reflect_toggle" checked={p.reflect === true} onChange={(on) => set({ reflect: on })} />
      </SettingRow>
      {error && (
        <p className="settings-error" data-testid="persona_save_error">
          {error}
        </p>
      )}
      <div className="persona-editor__bottom">
        <Button testid="persona_save" className="persona-editor__save" disabled={saving || !id || !p.model.trim()} onClick={save}>
          {create ? "Create" : "Save"}
        </Button>
      </div>
    </main>
  );
}

export function PersonaEditorScreen(): ReactElement {
  const { id } = useParams();
  const create = !id;
  const [start, setStart] = useState<PersonaProfile | null>(null);
  const [models, setModels] = useState<ModelOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const modelsP = hubRequest<ModelOption[]>("models.list", {}).catch(() => [] as ModelOption[]);
    const profileP = id ? hubRequest<PersonaProfile>("persona.get", { personaId: id }) : Promise.resolve(null);
    Promise.all([modelsP, profileP])
      .then(([m, prof]) => {
        if (!alive) return;
        setModels(m);
        setStart(prof ?? newPersona(m));
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Failed to load the persona."));
    return () => {
      alive = false;
    };
  }, [id]);
  if (!start || !models) {
    return (
      <main data-testid="persona_editor" className="settings-page">
        <ScreenHeader title={create ? "New persona" : "Edit persona"} back="/settings/personas" />
        {error ? <p className="settings-error">{error}</p> : <EmptyHint text="Loading…" />}
      </main>
    );
  }
  return <PersonaForm key={id ?? "new"} start={start} create={create} models={models} />;
}
