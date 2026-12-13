// Ajustes → Personas (PersonaSettings.kt, decisión 0016: la ficha de un bot
// en Grok): arriba eliges a quién con sus píldoras; debajo, su mascota
// grande, nombre, rol, «Edit» y «New persona», y sus campos de solo lectura.
import { useState, type ReactElement } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { SegmentChip } from "../kit/SegmentChip.tsx";
import { Button } from "../kit/Button.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { personaLook } from "../kit/mascot/look.ts";
import { LabeledField } from "../kit/Page.tsx";
import { effortLabel, modeLabel, modelLabel } from "../chat/chatModel.ts";
import { roleLabel, runtimeLabel, usePersonaList } from "./types.ts";
import "./persona.css";

export function PersonasSection(): ReactElement {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { personas, error } = usePersonaList();
  const [picked, setPicked] = useState<string | null>(() => params.get("persona"));
  const header = <ScreenHeader title="Personas" back="/settings" />;
  if (error || personas === null || personas.length === 0) {
    return (
      <main data-testid="settings_section_personas" className="settings-page">
        {header}
        {error ? (
          <p className="settings-error">{error}</p>
        ) : personas === null ? (
          <EmptyHint text="Loading…" />
        ) : (
          <div className="persona-empty">
            <EmptyHint text="This hub has no personas yet." testid="personas_empty" />
            <Button testid="persona_new" onClick={() => navigate("/settings/personas/new")}>
              New persona
            </Button>
          </div>
        )}
      </main>
    );
  }
  const p = personas.find((x) => x.id === picked) ?? personas[0]!;
  const look = personaLook(p);
  return (
    <main data-testid="settings_section_personas" className="settings-page">
      {header}
      <div className="persona-picker" role="tablist" aria-label="Personas">
        {personas.map((x) => {
          const l = personaLook(x);
          return (
            <SegmentChip
              key={x.id}
              role="tab"
              variant="outline"
              text={x.name}
              selected={x.id === p.id}
              testid={`persona_chip_${x.id}`}
              leading={<Mascot shape={l.shape} color={l.color} hat={l.hat} primary={l.primary} size={22} />}
              onClick={() => setPicked(x.id)}
            />
          );
        })}
      </div>
      <div className="persona-card" data-testid={`persona_card_${p.id}`}>
        <Mascot shape={look.shape} color={look.color} hat={look.hat} primary={look.primary} size={96} />
        <h2 className="persona-card__name">{p.name}</h2>
        <span className="persona-card__role">{roleLabel(p.role)}</span>
        <div className="persona-chips persona-chips--center persona-card__actions">
          <Button testid="persona_edit" onClick={() => navigate(`/settings/personas/${p.id}`)}>
            Edit {p.name}
          </Button>
          <Button variant="secondary" testid="persona_new" onClick={() => navigate("/settings/personas/new")}>
            New persona
          </Button>
        </div>
      </div>
      <div className="persona-fields">
        <LabeledField label="Name" value={p.name} readOnly />
        <LabeledField label="Role" value={roleLabel(p.role)} readOnly />
        <div className="persona-fields__pair">
          <LabeledField label="Runtime" value={runtimeLabel(p.runtime)} readOnly />
          <LabeledField label="Model" value={modelLabel(p.model)} readOnly />
        </div>
        <div className="persona-fields__pair">
          <LabeledField label="Effort" value={effortLabel(p.effort)} readOnly />
          <LabeledField label="Permission mode" value={modeLabel(p.permissionMode ?? "default")} readOnly />
        </div>
      </div>
    </main>
  );
}
