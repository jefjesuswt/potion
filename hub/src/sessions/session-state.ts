import type { SessionState } from "../protocol/index.ts";

export type SessionSignal =
  | "dequeued"
  | "ready"
  | "resumed"
  | "message_sent"
  /** El agente produce algo (texto o herramienta). Con la sesión libre, es que empezó un turno sin avisar. */
  | "activity"
  | "permission_wait"
  | "permission_done"
  | "turn_end"
  | "stopped"
  | "failed";

/** Transiciones válidas. Una señal que no aparece para un estado deja el estado igual. */
const TRANSITIONS: Record<SessionState, Partial<Record<SessionSignal, SessionState>>> = {
  queued: { dequeued: "starting", stopped: "stopped", failed: "error" },
  starting: { ready: "idle", message_sent: "running", turn_end: "idle", stopped: "stopped", failed: "error" },
  idle: { message_sent: "running", activity: "running", stopped: "stopped", failed: "error" },
  running: { permission_wait: "waiting_permission", turn_end: "idle", stopped: "stopped", failed: "error" },
  waiting_permission: { permission_done: "running", turn_end: "idle", stopped: "stopped", failed: "error" },
  stopped: { resumed: "starting" },
  error: { resumed: "starting" },
};

export function nextState(current: SessionState, signal: SessionSignal): SessionState {
  return TRANSITIONS[current][signal] ?? current;
}
