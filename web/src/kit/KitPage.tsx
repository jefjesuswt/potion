// Página /kit (solo dev): enseña todos los componentes en claro y en oscuro.
// Se fuerza con ?theme=light|dark para las capturas; sin parámetro usa el SO.
import { useState, type ReactElement } from "react";
import { useSearchParams } from "react-router-dom";
import { applyTheme, Dark, Light } from "../theme/tokens.ts";
import { Badge, Chip } from "./Chip.tsx";
import { Card } from "./Card.tsx";
import { ListRow } from "./ListRow.tsx";
import { Sheet } from "./Sheet.tsx";
import { Tabs } from "./Tabs.tsx";
import { Toast } from "./Toast.tsx";
import { EmptyHint, EmptyState } from "./EmptyState.tsx";
import { Skeleton, Spinner } from "./Spinner.tsx";
import { ErrorBanner } from "./ErrorBanner.tsx";
import { Button } from "./Button.tsx";
import { IconButton } from "./IconButton.tsx";
import { ConnectionBanner } from "./ConnectionBanner.tsx";

function Section({ title, testid, children }: { title: string; testid: string; children: ReactElement | ReactElement[] }) {
  return (
    <section data-testid={testid} className="kit-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function KitPage(): ReactElement {
  const [q] = useSearchParams();
  const forced = q.get("theme");
  const tokens = forced === "dark" ? Dark : forced === "light" ? Light : null;
  if (tokens) applyTheme(document.documentElement, tokens);
  const [tab, setTab] = useState("a");
  const [sheet, setSheet] = useState(false);
  const [toast, setToast] = useState(true);
  return (
    <main data-testid="kit_page" className="kit-page">
      <h1>Kit</h1>
      <Section title="Buttons" testid="kit_section_buttons">
        <>
          <Button variant="primary">Primary</Button> <Button variant="secondary">Secondary</Button>{" "}
          <Button variant="ghost">Ghost</Button> <Button variant="danger">Danger</Button>{" "}
          <Button variant="primary" disabled>
            Disabled
          </Button>{" "}
          <IconButton label="Star" size={32} fill="surface">
            ★
          </IconButton>{" "}
          <IconButton label="Muted" size={32} fill="surface" active testid="kit_icon_button_active">
            ✓
          </IconButton>
        </>
      </Section>
      <Section title="Chips and badges" testid="kit_section_chips">
        <>
          <Chip text="Neutral" tone="neutral" /> <Chip text="Ok" tone="ok" /> <Chip text="Info" tone="info" />{" "}
          <Chip text="Warn" tone="warn" /> <Chip text="Err" tone="err" /> <Chip text="S" tone="info" size="small" />{" "}
          <Badge count={3} /> <Badge count={120} />
        </>
      </Section>
      <Section title="Cards" testid="kit_section_cards">
        <>
          <Card tone="surface">surface</Card> <Card tone="surface2">surface2 (GroupCard)</Card>{" "}
          <Card tone="surface3">surface3</Card> <Card selected>selected</Card>
        </>
      </Section>
      <Section title="List rows" testid="kit_section_rows">
        <>
          <ListRow leading="◆" title="Row normal" subtitle="subtitle" trailing={<Chip text="Ok" tone="ok" />} />
          <ListRow title="Compact selected" density="compact" selected subtitle="muted sub" onClick={() => {}} />
          <ListRow title="Indented media" density="media" indent={16} onClick={() => setSheet(true)} />
        </>
      </Section>
      <Section title="Tabs" testid="kit_section_tabs">
        <Tabs
          tabs={[
            { id: "a", label: "Alpha" },
            { id: "b", label: "Beta" },
          ]}
          selected={tab}
          onSelect={setTab}
        />
      </Section>
      <Section title="Sheet" testid="kit_section_sheet">
        <>
          <Button variant="secondary" testid="kit_sheet_open" onClick={() => setSheet(true)}>
            Open sheet
          </Button>
          {sheet && (
            <Sheet title="Sheet title" onDismiss={() => setSheet(false)}>
              <p>Bottom sheet body on mobile, dialog on desktop.</p>
            </Sheet>
          )}
        </>
      </Section>
      <Section title="Toast" testid="kit_section_toast">
        <>
          {!toast && (
            <Button variant="ghost" testid="kit_toast_show" onClick={() => setToast(true)}>
              Show toast
            </Button>
          )}
          {toast && <Toast text="Card archived" onUndo={() => setToast(false)} onDismiss={() => setToast(false)} />}
        </>
      </Section>
      <Section title="Empty states" testid="kit_section_empty">
        <>
          <EmptyState title="Nothing here" text="Explain what to do next" />
          <EmptyHint text="One-line hint in muted" />
        </>
      </Section>
      <Section title="Loading" testid="kit_section_loading">
        <>
          <Spinner text="Loading…" />
          <Skeleton lines={2} />
        </>
      </Section>
      <Section title="Banners" testid="kit_section_banners">
        <>
          <ErrorBanner tone="warn" title="Heads up" text="Something needs attention" />
          <ErrorBanner tone="err" title="Failed" text="Something broke" onDismiss={() => {}} />
          <ConnectionBanner status={{ kind: "disconnected", attempt: 1, reason: "example" }} onRetry={() => {}} />
        </>
      </Section>
    </main>
  );
}
