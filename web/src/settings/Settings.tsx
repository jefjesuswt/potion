// Ajustes (ajustes.md): índice corto de secciones y cada una en su subpágina,
// con los bloques de Compose (Page.kt: etiqueta en mayúsculas + tarjeta de
// grupo). La fila de learnings lleva el contador y abre su propia pantalla.
// Hub (emparejar.md 6 y 9): dirección, «Pair another device» y «Unpair».
import { useContext, useEffect, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { PairDeviceDialog } from "../pairing/PairDevice.tsx";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { ListRow } from "../kit/ListRow.tsx";
import { Icon, type IconName } from "../kit/Icon.tsx";
import { Chip } from "../kit/Chip.tsx";
import { Button } from "../kit/Button.tsx";
import { PageSection, SettingRow } from "../kit/Page.tsx";
import { hubRequest } from "../client/hub-request.ts";
import { HubContext } from "../client/context.tsx";
import { useConnection } from "../state/connection.ts";
import type { MemoryProposal } from "./learnings.ts";
import "./settings.css";

interface NavItem {
  id: string;
  label: string;
  detail: string;
  icon: IconName;
}

const APP: NavItem[] = [
  { id: "general", label: "General", detail: "Theme, motion and language", icon: "settings" },
  { id: "chat", label: "Chat", detail: "What shows up in your chats", icon: "chat" },
  { id: "notifications", label: "Notifications", detail: "Alerts on this device", icon: "bell" },
];
const AGENTS: NavItem[] = [
  { id: "knowledge", label: "Knowledge", detail: "About you and what each persona remembers", icon: "book" },
  { id: "personas", label: "Personas", detail: "Who they are, model and permissions", icon: "user" },
];
const HUB: NavItem[] = [{ id: "hub", label: "Hub", detail: "Address and pairing", icon: "monitor" }];

function NavRow({ item, trailing }: { item: NavItem; trailing?: ReactElement }): ReactElement {
  const navigate = useNavigate();
  return (
    <ListRow
      testid={`settings_nav_${item.id}`}
      className="settings-nav-row"
      title={item.label}
      subtitle={item.detail}
      leading={
        <span className="settings-nav-row__icon">
          <Icon name={item.icon} size={18} />
        </span>
      }
      trailing={
        <span className="settings-nav-row__end">
          {trailing}
          <Icon name="chevron-right" size={16} />
        </span>
      }
      onClick={() => navigate(`/settings/${item.id}`)}
    />
  );
}

/** Pendientes de reflect para el contador del índice (sin listar propuestas). */
function usePendingLearnings(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    hubRequest<MemoryProposal[]>("memory.proposals.list", { status: "pending" })
      .then((list) => alive && setN(list.length))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return n;
}

export function SettingsIndex(): ReactElement {
  const pending = usePendingLearnings();
  return (
    <main data-testid="settings_index" className="settings-page">
      <ScreenHeader title="Settings" back="/" backPhoneOnly />
      <PageSection title="App">
        {APP.map((i) => (
          <NavRow key={i.id} item={i} />
        ))}
      </PageSection>
      <PageSection title="Agents">
        {AGENTS.map((i) => (
          <NavRow key={i.id} item={i} />
        ))}
        <NavRow
          item={{ id: "learnings", label: "Learnings to review", detail: "What the personas want to remember", icon: "sparkle" }}
          trailing={pending > 0 ? <Chip testid="learnings_badge" tone="info" size="small" text={`${pending} to review`} /> : undefined}
        />
      </PageSection>
      <PageSection title="Hub">
        {HUB.map((i) => (
          <NavRow key={i.id} item={i} />
        ))}
      </PageSection>
    </main>
  );
}

export function SettingsHub({ onUnpair }: { onUnpair: () => void }): ReactElement {
  const [pairing, setPairing] = useState(false);
  const url = useContext(HubContext)?.url;
  const connected = useConnection((s) => s.kind === "connected");
  return (
    <main data-testid="settings_section_hub" className="settings-page">
      <ScreenHeader title="Hub" back="/settings" />
      <PageSection title="This hub">
        <SettingRow label="Address" detail={url ?? "Not paired"}>
          <Chip testid="hub_status" tone={connected ? "ok" : "neutral"} text={connected ? "Connected" : "Offline"} />
        </SettingRow>
        <SettingRow label="Pair another device" detail="WebSocket URL & 6-digit PIN">
          <Button variant="secondary" testid="pair_device_button" disabled={!connected} onClick={() => setPairing(true)}>
            Show PIN
          </Button>
        </SettingRow>
        <SettingRow label="Unpair" detail="Forget this hub on this device">
          <Button variant="danger" testid="unpair_button" onClick={onUnpair}>
            Unpair
          </Button>
        </SettingRow>
      </PageSection>
      {pairing && <PairDeviceDialog onClose={() => setPairing(false)} />}
    </main>
  );
}
