import type { TokenStore } from "./api/token-store.ts";
import type { Screenshot } from "./artifacts/artifact-thumbnails.ts";
import type { Cdp } from "./browser/cdp-client.ts";
import type { LaunchChromium } from "./browser/chromium-process.ts";
import type { Spawn } from "./gates/gate-runner.ts";
import type { LooseSource } from "./loose/loose-source.ts";
import type { NodeConfig } from "./nodes/node-pairing.ts";
import type { PlanFiles } from "./plans/plan-files.ts";
import type { LooseRuntime } from "./protocol/index.ts";
import type { PushDetail } from "./push/push-dispatcher.ts";
import type { PushNotifier } from "./push/push-notifier.ts";
import type { AgentRuntime } from "./runtime/agent-runtime.ts";
import type { AskModel } from "./runtime/cheap-model.ts";
import type { FetchLike } from "./search/searxng-client.ts";
import type { MemoryProbe } from "./sessions/capacity-guard.ts";
import type { TitleModel } from "./sessions/session-titler.ts";
import type { AsyncRunCommand } from "./shared/run-command.ts";
import type { PtySpawn } from "./terminal/pty.ts";
import type { FolderBrowser } from "./workspace/folder-browser.ts";
import type { GitChanges } from "./workspace/git-changes.ts";
import type { GithubRepos } from "./workspace/github-repos.ts";

import type { PushStatus } from "./protocol/push.ts";

export type PushOptions = {
  /** Extra además del WebSocket (ntfy en producción, falso en tests). */
  notifier?: PushNotifier;
  secret: string;
  hubUrl: string;
  detail: PushDetail;
  /** Etiqueta para `push.status`; por defecto según haya extra o no. */
  transport?: PushStatus["transport"];
};

export type SearchOptions = {
  searxngUrl?: string;
  autostart?: boolean;
  fetch?: FetchLike;
  run?: AsyncRunCommand;
  which?: (bin: string) => string | null;
  warn?: (message: string) => void;
};

export type NodeLinkTimings = {
  heartbeatMs?: number;
  initialReconnectMs?: number;
  maxReconnectMs?: number;
};

export type NodeChannelTimings = {
  helloTimeoutMs?: number;
  offlineAfterMs?: number;
  heartbeatCheckMs?: number;
  callTimeoutMs?: number;
  fanoutTimeoutMs?: number;
};

export type HubOptions = {
  dbPath: string;
  personasDir: string;
  host: string;
  port: number;
  maxConcurrentSessions: number;
  /** Límites de concurrencia por runtime (`claude`, `opencode`, `agy`…). Si se omite, salen de defaults + maxConcurrentSessions. */
  runtimeLimits?: Record<string, number>;
  minFreeMemoryMb: number;
  /** Explorador de carpetas y repos de GitHub (los tests pasan unos falsos). */
  folders?: FolderBrowser;
  github?: GithubRepos;
  git?: GitChanges;
  /** Para tests: lanza los gates del harness sin procesos reales. */
  gateSpawn?: Spawn;
  /** Para tests: shells falsas en vez de un PTY real. */
  ptySpawn?: PtySpawn;
  /** Carpeta de datos de Potion (~/.potion). Por defecto, la que contiene personasDir. */
  home?: string;
  /** Runtime por defecto ("claude"). */
  runtime: AgentRuntime;
  /** Otros runtimes por nombre, p. ej. { opencode }. */
  extraRuntimes?: Record<string, AgentRuntime>;
  /** Binario de opencode para descubrir sesiones sueltas (`opencode session list`/`export`). */
  opencodeExecutable?: string;
  /** Solo tests: fuentes de sesiones sueltas por runtime (sin tocar ~/.claude, ~/.gemini ni opencode real). */
  looseSources?: Partial<Record<LooseRuntime, LooseSource>>;
  tokens: TokenStore;
  memoryProbe?: MemoryProbe;
  /** Plazos ajustables; solo los tests los cambian. */
  helloTimeoutMs?: number;
  interruptTurnEndTimeoutMs?: number;
  /** Sin esto no hay notificaciones push. */
  push?: PushOptions;
  /** Dónde buscar roles, en orden. Por defecto: `<home>/roles` y luego los `roles/` del repo. */
  rolesDirs?: string[];
  /** Modelos que generan títulos de sesión, en orden. Sin esto, solo se usa el título que dé el runtime (los tests no generan). */
  titleModels?: TitleModel[];
  /** Solo tests: mock del modelo para el paso `reflect`. */
  reflectAsk?: AskModel;
  /** Solo tests: dónde se copian las versiones de los planes (por defecto, `<proyecto>/.potion/plans`). */
  planFiles?: PlanFiles;
  /** Solo tests: Chromium y CDP falsos para el navegador compartido. */
  browser?: { launch: LaunchChromium; connect: (port: number) => Promise<Cdp>; screenshot?: Screenshot };
  /** Configuración y dependencias inyectables de búsqueda web (SearXNG local). */
  search?: SearchOptions;
  /** Modo nodo explícito (si se omite, se detecta `$home/node.json` automáticamente). */
  node?: NodeConfig & NodeLinkTimings;
  /** Plazos ajustables del NodeLink en tests cuando se usa `$home/node.json`. */
  nodeTimings?: NodeLinkTimings;
  /** Plazos ajustables del canal `/node` y reenvío en el principal (tests). */
  nodes?: NodeChannelTimings;
  /** Días en done antes del barrido automático de archivo (por defecto 7). */
  archiveAfterDays?: number;
  /** Lo mismo, anidado como en `config.yaml` (`board.archiveAfterDays`, vía `...config` en main.ts). */
  board?: { archiveAfterDays?: number };
  /** Carpeta con el `dist` de la web única (por defecto `POTION_WEB_DIR` o `web/dist` del repo). Solo tests. */
  webDir?: string;
  /** `true`: proxy a Vite en vez de leer `dist` (`POTION_WEB_DEV=1`). Solo tests. */
  webDev?: boolean;
  /** Puerto del Vite dev (por defecto 5173). Solo tests. */
  webDevPort?: number;
  /** Cierre limpio invocado por `hub.shutdown` (en producción, el mismo camino que SIGTERM). */
  onShutdown?: () => void | Promise<void>;
  /** `hub.restart` (0050): cierra y sale con 75 para que systemd lo levante. Sin esto, solo se cierra. */
  onRestart?: () => void | Promise<void>;
};
