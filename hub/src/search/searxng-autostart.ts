import type { SearchControlAction, SearchStatus } from "../protocol/index.ts";
import { DomainError } from "../shared/domain-error.ts";
import { runCommandAsync, type AsyncRunCommand } from "../shared/run-command.ts";
import type { FetchLike } from "./searxng-client.ts";

export const SEARXNG_CONTAINER = "searxng";
const PROBE_TIMEOUT_MS = 2_000;

export type SearxngServiceOptions = {
  baseUrl: string;
  autostart: boolean;
  fetch?: FetchLike;
  run?: AsyncRunCommand;
  which?: (bin: string) => string | null;
  warn?: (message: string) => void;
  probeTimeoutMs?: number;
};

/** Arranque automático y control vía Podman del contenedor local `searxng`. */
export class SearxngService {
  readonly baseUrl: string;
  readonly autostartEnabled: boolean;
  private readonly fetchImpl: FetchLike;
  private readonly run: AsyncRunCommand;
  private readonly which: (bin: string) => string | null;
  private readonly warn: (message: string) => void;
  private readonly probeTimeoutMs: number;

  constructor(opts: SearxngServiceOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.autostartEnabled = opts.autostart;
    this.fetchImpl = opts.fetch ?? fetch;
    this.run = opts.run ?? runCommandAsync;
    this.which = opts.which ?? Bun.which;
    this.warn = opts.warn ?? ((m) => console.warn(m));
    this.probeTimeoutMs = opts.probeTimeoutMs ?? PROBE_TIMEOUT_MS;
  }

  /** Comprueba si SearXNG responde en `/healthz` (o `/search?q=ping&format=json` si `/healthz` da 404). */
  async isReachable(): Promise<boolean> {
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/healthz`, {
        method: "GET",
        signal: AbortSignal.timeout(this.probeTimeoutMs),
      });
      if (res.ok) return true;
      if (res.status !== 404) return false;
      const fallback = await this.fetchImpl(`${this.baseUrl}/search?q=ping&format=json`, {
        method: "GET",
        signal: AbortSignal.timeout(this.probeTimeoutMs),
      });
      return fallback.ok;
    } catch {
      return false;
    }
  }

  /** Arranca `searxng` en segundo plano si no responde, `autostart` está activo y el contenedor existe. */
  async autostart(): Promise<boolean> {
    if (!this.autostartEnabled) return false;
    try {
      if (await this.isReachable()) return false;
      if (!this.which("podman")) {
        this.warn("SearXNG not started: podman not found in PATH");
        return false;
      }
      const exists = await this.run(["podman", "container", "exists", SEARXNG_CONTAINER]);
      if (!exists.ok) {
        this.warn(`SearXNG not started: container "${SEARXNG_CONTAINER}" does not exist`);
        return false;
      }
      const started = await this.run(["podman", "start", SEARXNG_CONTAINER]);
      if (!started.ok) {
        this.warn(`SearXNG not started: ${started.err.trim() || "podman start failed"}`);
        return false;
      }
      return true;
    } catch (err) {
      this.warn(`SearXNG not started: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  async status(): Promise<SearchStatus> {
    if (await this.isReachable()) {
      return { url: this.baseUrl, state: "running", autostart: this.autostartEnabled };
    }
    if (!this.which("podman")) {
      return { url: this.baseUrl, state: "not_installed", autostart: this.autostartEnabled };
    }
    const exists = await this.run(["podman", "container", "exists", SEARXNG_CONTAINER]);
    return {
      url: this.baseUrl,
      state: exists.ok ? "stopped" : "not_installed",
      autostart: this.autostartEnabled,
    };
  }

  async control(action: SearchControlAction): Promise<SearchStatus> {
    if (!this.which("podman")) {
      throw new DomainError("unavailable", "Podman is not installed.");
    }
    const res = await this.run(["podman", action, SEARXNG_CONTAINER]);
    if (!res.ok) {
      throw new DomainError("unavailable", res.err.trim() || `podman ${action} ${SEARXNG_CONTAINER} failed`);
    }
    return this.status();
  }
}
