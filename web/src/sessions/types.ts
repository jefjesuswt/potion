// Sesiones 1.3: tipos locales que reflejan el protocolo del hub.
// Fuentes: hub/src/protocol/hub-messages.ts (SessionSummary),
// hub/src/protocol/loose.ts (LooseSession), hub/src/protocol/nodes.ts,
// hub/src/protocol/board.ts (Card). La web no importa el hub: si el hub
// añade campos (p. ej. Card.after de 0053), aquí llegan como opcionales.
export type SessionState =
  | "queued"
  | "starting"
  | "idle"
  | "running"
  | "waiting_permission"
  | "stopped"
  | "error";
export type SessionStarter = "you" | "agent" | "review" | "arena" | "debate" | "routine";

export interface SessionSummary {
  id: string;
  personaId: string;
  kind?: "persona" | "loose";
  runtime?: string;
  nodeId?: string;
  projectDir: string;
  environment?: string | null;
  title: string;
  state: SessionState;
  parentSessionId?: string | null;
  startedBy?: SessionStarter;
  preview?: string;
  createdAt: number;
  updatedAt: number;
}

/** Lo que la UI usa de personas.list (PersonaSummary del hub): nombre y aspecto. */
export interface PersonaInfo {
  id: string;
  name: string;
  role?: string;
  color?: string;
  shape?: string;
  runtime?: string;
  model?: string;
  effort?: string | null;
  permissionMode?: string;
}

export interface LooseSession {
  runtime: "claude" | "opencode" | "agy";
  id: string;
  title: string;
  projectDir: string;
  gitBranch?: string;
  updatedAt: number;
  createdAt?: number;
  canFork: boolean;
  inUse?: boolean;
  nodeId?: string;
}

export interface LooseHistoryMessage {
  role: "user" | "assistant" | "system";
  text: string;
  at?: number;
}

export interface NodeInfo {
  id: string;
  name: string;
  online: boolean;
  lastSeenAt?: number | null;
  runtimes?: string[];
}

/** Subconjunto de Card que enseña la UI de sesiones (el detalle es de 1.4). */
export interface CardRef {
  id: string;
  title: string;
  status: string;
  archived?: boolean;
  environment?: string;
  projectDir?: string;
  ownerSessionId?: string;
  /** Propuesta 0053 (aún no en el hub): ids de tarjetas que bloquean esta. */
  after?: string[];
}

export type Starter = SessionStarter;

const NEEDS_ATTENTION: ReadonlySet<SessionState> = new Set(["waiting_permission", "queued"]);

/** Quién abrió la sesión (chats-de-agentes.md: sin startedBy, parent manda). */
export function starterOf(s: Pick<SessionSummary, "startedBy" | "parentSessionId">): Starter {
  if (s.startedBy) return s.startedBy;
  return s.parentSessionId ? "agent" : "you";
}

/** Sesión de agente = todo lo que no abriste tú. */
export function isAgentSession(s: Pick<SessionSummary, "startedBy" | "parentSessionId">): boolean {
  return starterOf(s) !== "you";
}

/** Environment efectivo (selector-environment.md: sin environment, projectDir). */
export function envOfSession(s: Pick<SessionSummary, "environment" | "projectDir">): string | null {
  if (s.environment === null) return null;
  return s.environment ?? s.projectDir;
}

/** Nombre corto del environment (basename; si choca, la tarjeta 2.2 lo desambigua). */
export function displayEnv(path: string): string {
  const clean = path.replace(/\/+$/, "");
  const base = clean.split("/").pop() ?? clean;
  return base || path;
}

/** Parada hace más de `days` días → plegada en archivadas (ciclo-de-vida 4). */
export function isArchivedSession(
  s: Pick<SessionSummary, "state" | "updatedAt">,
  now: number,
  days = 7,
): boolean {
  return s.state === "stopped" && now - s.updatedAt > days * 86_400_000;
}

export function isRunningSession(s: Pick<SessionSummary, "state">): boolean {
  return s.state === "running" || s.state === "starting" || s.state === "waiting_permission";
}

/** Sesiones ordenadas: primero las que esperan algo, luego trabajando, luego resto por updatedAt. */
export function sortAgentSessions<T extends Pick<SessionSummary, "state" | "updatedAt">>(list: T[]): T[] {
  const rank = (s: T): number => (NEEDS_ATTENTION.has(s.state) ? 0 : isRunningSession(s) ? 1 : 2);
  return [...list].sort((a, b) => rank(a) - rank(b) || b.updatedAt - a.updatedAt);
}

/** "2 running" / "1 trabajando": cuenta las ocupadas (chats-de-agentes 1). */
export function runningCount(list: Pick<SessionSummary, "state">[]): number {
  return list.filter(isRunningSession).length;
}

export function relativeTime(ts: number, now: number): string {
  const mins = Math.max(0, Math.round((now - ts) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** Etiqueta de origen de una sesión (from {name} / Review / Arena / Debate / Routine). */
export function sessionOrigin(starter: Starter, parentPersona?: string): string {
  switch (starter) {
    case "review":
      return "Review";
    case "arena":
      return "Arena";
    case "debate":
      return "Debate";
    case "routine":
      return "Routine";
    default:
      return parentPersona ? `from ${parentPersona}` : "agent";
  }
}

/** Rótulo corto del estado de una sesión. */
export function stateLabel(state: SessionState): string {
  switch (state) {
    case "running":
      return "working";
    case "starting":
      return "starting";
    case "waiting_permission":
      return "waiting";
    case "queued":
      return "queued";
    case "idle":
      return "idle";
    case "stopped":
      return "stopped";
    case "error":
      return "error";
  }
}

/** Rótulo del estado como en Compose (`SessionState.label()`): filas de tareas y cabeceras. */
export function stateTitle(state: SessionState): string {
  switch (state) {
    case "queued":
      return "Queued";
    case "starting":
      return "Starting";
    case "idle":
      return "Ready";
    case "running":
      return "Working";
    case "waiting_permission":
      return "Waiting for permission";
    case "stopped":
      return "Stopped";
    case "error":
      return "Error";
  }
}

/** Hora corta de las listas de Compose (`ago` de BoardModel.kt): now, 5 min ago, 2 h ago, 3 d ago. */
export function ago(ts: number, now: number): string {
  const min = Math.floor(Math.max(0, now - ts) / 60_000);
  if (min < 1) return "now";
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 1440)} d ago`;
}

/** Carpeta interna de chats del hub o ruta vacía = «No environment» (Environment.kt `isNoEnvironment`). */
export function isNoEnvironment(dir: string): boolean {
  const norm = dir.replace(/\\/g, "/").replace(/\/+$/, "");
  return norm === "" || norm.endsWith("/.potion/chats") || norm.includes("/.potion/chats/");
}

/** Mensaje en markdown como una línea de texto (vistas previas). */
export function plainPreview(text: string): string {
  return text.replace(/[`*_#>]/g, "").replace(/\s+/g, " ").trim();
}

/** Etiqueta de carpeta de una fila (LooseSessionsModel.kt `shortFolder`). */
export function folderLabel(dir: string): string {
  return isNoEnvironment(dir) ? "No environment" : displayEnv(dir);
}
