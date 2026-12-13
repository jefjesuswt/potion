// Ajustes → Knowledge (conocimiento.md, KnowledgeSection.kt): «About you»
// con USER.md (contador x/1375 y Save) y «Memory per persona»: una fila por
// persona con mascota, barra de uso x/2200 (aviso al pasar el 85 %) y, al
// tocarla, su MEMORY.md editable que se guarda con persona.save. Las
// propuestas de reflect no viven aquí: tienen su pantalla (Learnings.tsx).
import { useEffect, useState, type ReactElement } from "react";
import { useSearchParams } from "react-router-dom";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { ListRow } from "../kit/ListRow.tsx";
import { Icon } from "../kit/Icon.tsx";
import { Button } from "../kit/Button.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { personaLook } from "../kit/mascot/look.ts";
import { LabeledField, PageSection, ProgressBar } from "../kit/Page.tsx";
import { hubRequest } from "../client/hub-request.ts";
import { usePersonaList, type PersonaProfile, type PersonaSummary } from "../persona/types.ts";
import { MEMORY_MAX, USER_MAX, usageTone } from "./learnings.ts";
import "./settings.css";

const errText = (e: unknown, fallback: string): string => (e instanceof Error ? e.message : fallback);

function Counter({ chars, max, testid }: { chars: number; max: number; testid: string }): ReactElement {
  return (
    <span className="settings-count" data-testid={testid} data-tone={usageTone(chars, max)}>
      {chars}/{max}
    </span>
  );
}

function AboutYou(): ReactElement {
  const [loaded, setLoaded] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    hubRequest<{ text: string }>("user.get", {})
      .then((r) => {
        setLoaded(r.text);
        setText(r.text);
      })
      .catch((e) => {
        setLoaded("");
        setError(errText(e, "Failed to load USER.md."));
      });
  }, []);
  const save = (): void => {
    if (text.length > USER_MAX) return setError(`USER.md exceeds ${USER_MAX} characters. Trim it before saving.`);
    setSaving(true);
    hubRequest("user.save", { text })
      .then(() => {
        setLoaded(text);
        setError(null);
      })
      .catch((e) => setError(errText(e, "Failed to save USER.md.")))
      .finally(() => setSaving(false));
  };
  return (
    <PageSection
      title="About you (USER.md)"
      description="Every persona reads this: who you are, your preferences and habits. They add to it as they learn; the limit makes them keep only what matters."
    >
      {loaded === null ? (
        <EmptyHint text="Loading…" className="settings-pad" />
      ) : (
        <div className="settings-stack">
          <LabeledField
            label="Profile"
            value={text}
            placeholder="I'm…, I prefer…, I usually…"
            lines={6}
            testid="knowledge_user_input"
            onChange={(v) => {
              setText(v);
              setError(null);
            }}
          />
          {error && (
            <p className="settings-error" data-testid="knowledge_user_error">
              {error}
            </p>
          )}
          <div className="settings-row-end">
            <Counter chars={text.length} max={USER_MAX} testid="knowledge_user_count" />
            <Button testid="save_user_btn" disabled={saving || text === loaded} onClick={save}>
              Save
            </Button>
          </div>
        </div>
      )}
    </PageSection>
  );
}

function MemoryEditor({ persona, onSaved }: { persona: PersonaSummary; onSaved: (chars: number) => void }): ReactElement {
  const [profile, setProfile] = useState<PersonaProfile | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    hubRequest<PersonaProfile>("persona.get", { personaId: persona.id })
      .then((p) => {
        setProfile(p);
        setDraft(p.memory);
      })
      .catch((e) => setError(errText(e, "Failed to load MEMORY.md.")));
  }, [persona.id]);
  const save = (): void => {
    if (!profile) return;
    if (draft.length > MEMORY_MAX) return setError(`MEMORY.md exceeds ${MEMORY_MAX} characters. Trim it before saving.`);
    setSaving(true);
    hubRequest("persona.save", { profile: { ...profile, memory: draft }, create: false })
      .then(() => {
        setProfile({ ...profile, memory: draft });
        setError(null);
        onSaved(draft.length);
      })
      .catch((e) => setError(errText(e, "Failed to save MEMORY.md.")))
      .finally(() => setSaving(false));
  };
  return (
    <div className="settings-inset" data-testid={`knowledge_memory_${persona.id}`}>
      {profile === null && !error ? (
        <EmptyHint text="Loading…" />
      ) : (
        <>
          <LabeledField
            value={draft}
            placeholder="One line per memory"
            lines={5}
            testid={`knowledge_memory_input_${persona.id}`}
            onChange={(v) => {
              setDraft(v);
              setError(null);
            }}
          />
          {error && (
            <p className="settings-error" data-testid="knowledge_memory_error">
              {error}
            </p>
          )}
          <div className="settings-row-end settings-row-end--right">
            <Counter chars={draft.length} max={MEMORY_MAX} testid={`knowledge_draft_count_${persona.id}`} />
            <Button testid={`knowledge_save_${persona.id}`} disabled={saving || !profile} onClick={save}>
              Save
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function MemoryPerPersona(): ReactElement {
  const { personas, error } = usePersonaList();
  const [params] = useSearchParams();
  const [open, setOpen] = useState<string | null>(() => params.get("persona"));
  const [chars, setChars] = useState<Record<string, number>>({});
  return (
    <PageSection title="Memory per persona" description="What each persona remembers across sessions. Tap a row to edit its MEMORY.md.">
      {error && <p className="settings-error settings-pad">{error}</p>}
      {personas === null && !error && <EmptyHint text="Loading…" className="settings-pad" />}
      {personas?.length === 0 && <EmptyHint text="No personas yet." className="settings-pad" />}
      <div className="settings-list">
        {personas?.map((p) => {
          const look = personaLook(p);
          const len = chars[p.id] ?? p.memoryChars ?? 0;
          const tone = usageTone(len, MEMORY_MAX);
          const expanded = open === p.id;
          return (
            <div key={p.id}>
              <ListRow
                testid={`knowledge_persona_${p.id}`}
                density="media"
                selected={expanded}
                title={p.name}
                leading={<Mascot shape={look.shape} color={look.color} hat={look.hat} primary={look.primary} size={32} />}
                trailing={
                  <span className="settings-usage">
                    <ProgressBar fraction={len / MEMORY_MAX} tone={tone} className="settings-usage__bar" testid={`knowledge_usage_bar_${p.id}`} />
                    <Counter chars={len} max={MEMORY_MAX} testid={`knowledge_usage_${p.id}`} />
                    <Icon name={expanded ? "chevron-up" : "chevron-down"} size={16} />
                  </span>
                }
                onClick={() => setOpen(expanded ? null : p.id)}
              />
              {expanded && <MemoryEditor persona={p} onSaved={(n) => setChars((c) => ({ ...c, [p.id]: n }))} />}
            </div>
          );
        })}
      </div>
    </PageSection>
  );
}

export function SettingsKnowledge(): ReactElement {
  return (
    <main data-testid="settings_section_knowledge" className="settings-page">
      <ScreenHeader title="Knowledge" back="/settings" />
      <AboutYou />
      <MemoryPerPersona />
    </main>
  );
}
