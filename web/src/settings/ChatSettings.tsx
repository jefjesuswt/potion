// Ajustes → Chat (ajustes.md estado 6): «Show agent messages in chat»,
// apagado por defecto y guardado en el cliente (agentMessages.ts). Es el único
// sitio donde se cambia; el chat lo lee al abrirse.
import { useState, type ReactElement } from "react";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { PageSection, SettingRow, SettingSwitch } from "../kit/Page.tsx";
import { setShowAgentMessages, showAgentMessages } from "./agentMessages.ts";
import "./settings.css";

export function SettingsChat(): ReactElement {
  const [on, setOn] = useState(() => showAgentMessages());
  return (
    <main data-testid="settings_section_chat" className="settings-page">
      <ScreenHeader title="Chat" back="/settings" />
      <PageSection title="Messages">
        <SettingRow label="Show agent messages in chat" detail="Agent-to-agent messages show inline instead of a notice that opens the thread">
          <SettingSwitch
            label="Show agent messages in chat"
            testid="show_agent_messages"
            checked={on}
            onChange={(next) => {
              setOn(next);
              setShowAgentMessages(next);
            }}
          />
        </SettingRow>
      </PageSection>
    </main>
  );
}
