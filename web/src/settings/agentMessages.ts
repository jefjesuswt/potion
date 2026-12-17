// «Show agent messages in chat» (mensajes-del-sistema.md): se enciende en
// Ajustes → Chat, la lee el chat al abrirse y se guarda en el cliente.
export const SHOW_AGENT_KEY = "potion_show_agent_messages";

export function showAgentMessages(): boolean {
  try {
    return window.localStorage.getItem(SHOW_AGENT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setShowAgentMessages(on: boolean): void {
  try {
    window.localStorage.setItem(SHOW_AGENT_KEY, on ? "1" : "0");
  } catch {
    // sin almacenamiento (modo privado): el interruptor solo dura esta visita
  }
}
