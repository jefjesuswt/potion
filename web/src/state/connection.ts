// Estado de conexión (un store por dominio, plan §2). Refleja el
// ConnectionStatus del HubClient con los estados de gpui-shell.md.
import { create } from "zustand";
import type { ConnectionStatus } from "../client/hub.ts";

interface ConnectionState extends ConnectionStatus {
  set: (s: ConnectionStatus) => void;
}

export const useConnection = create<ConnectionState>((set) => ({
  kind: "connecting",
  attempt: 1,
  set: (s) => set(s),
}));
