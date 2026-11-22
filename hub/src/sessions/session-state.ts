import type { SessionState } from "../protocol/index.ts";

export type SessionSignal =
  | "message_sent"
  | "permission_wait"
  | "permission_done"
  | "turn_end"
  | "stopped"
  | "failed";

/** Transiciones válidas. Una señal que no aparece para un estado deja el estado igual. */
const TRANSITIONS: Record<SessionState, Partial<Record<SessionSignal, SessionState>>> = {
  starting: { message_sent: "running", turn_end: "idle", stopped: "stopped", failed: "error" },
  idle: { message_sent: "running", stopped: "stopped", failed: "error" },
  running: { permission_wait: "waiting_permission", turn_end: "idle", stopped: "stopped", failed: "error" },
  waiting_permission: { permission_done: "running", turn_end: "idle", stopped: "stopped", failed: "error" },
  stopped: {},
  error: {},
};

export function nextState(current: SessionState, signal: SessionSignal): SessionState {
  return TRANSITIONS[current][signal] ?? current;
}
