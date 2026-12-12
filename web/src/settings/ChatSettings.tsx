// Ajustes → Chat (ajustes.md estado 6): «Show agent messages in chat»,
// apagado por defecto y guardado en el cliente. Es la misma preferencia que el
// interruptor del menú del chat (J3, ChatView.tsx `potion_show_agent_messages`,
// "1"/"0"): el chat la lee al abrirse, así que basta con escribir la clave.
import { useState, type ReactElement } from "react";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { PageSection, SettingRow, SettingSwitch } from "../kit/Page.tsx";
import "./settings.css";

export const SHOW_AGENT_KEY = "potion_show_agent_messages";

export function showAgentMessages(): boolean {
  try {
    return window.localStorage.getItem(SHOW_AGENT_KEY) === "1";
  } catch {
    return false;
  }
}

function setShowAgentMessages(on: boolean): void {
  try {
    window.localStorage.setItem(SHOW_AGENT_KEY, on ? "1" : "0");
  } catch {
    // sin almacenamiento (modo privado): el interruptor solo dura esta visita
  }
}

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
