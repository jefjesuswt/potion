import type { ArtifactLinks } from "../artifacts/artifact-links.ts";
import type { ArtifactStore } from "../artifacts/artifact-store.ts";
import type { ArtifactThumbnails } from "../artifacts/artifact-thumbnails.ts";
import { ARTIFACT_VIEWER } from "../protocol/index.ts";
import type { BrowserService } from "../browser/browser-service.ts";
import type { BrowserView } from "../browser/browser-view.ts";
import type { HubBus } from "../hub-events.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { HandlerMap } from "./router.ts";

export type BrowserHandlerDeps = {
  browsers: BrowserService;
  artifacts: ArtifactStore;
  links: ArtifactLinks;
  thumbnails: ArtifactThumbnails;
  bus: HubBus;
  /** Origen HTTP del hub visto desde su propia máquina (lo abre el Chromium local). */
  origin: () => string;
};

/** Lo que falla dentro de CDP (pestaña cerrada, navegador caído) llega a la app como "unavailable". */
async function onView(browsers: BrowserService, projectDir: string, fn: (v: BrowserView) => Promise<void>): Promise<void> {
  const view = await browsers.view(projectDir);
  try {
    await fn(view);
  } catch (err) {
    if (err instanceof DomainError) throw err;
    throw new DomainError("unavailable", (err as Error).message);
  }
}

/** Navegador compartido y artefactos (docs/decisions/0042). Los usan la app (humano) y la herramienta de las sesiones. */
export const browserHandlers = ({ browsers, artifacts, links, thumbnails, bus, origin }: BrowserHandlerDeps): HandlerMap => ({
  "browser.open": ({ projectDir, start }) => browsers.state(projectDir, start),
  "browser.watch": ({ projectDir, width, height }) => browsers.watch(projectDir, width, height),
  "browser.unwatch": ({ projectDir }) => browsers.unwatch(projectDir),
  "browser.navigate": ({ projectDir, url }) => onView(browsers, projectDir, (v) => v.navigate(withScheme(url))),
  "browser.history": ({ projectDir, action }) => onView(browsers, projectDir, (v) => v.history(action)),
  "browser.selectTab": ({ projectDir, targetId }) => onView(browsers, projectDir, (v) => v.select(targetId)),
  "browser.mouse": ({ projectDir, ...m }) => onView(browsers, projectDir, (v) => v.mouse(m)),
  "browser.key": ({ projectDir, key, text, modifiers }) => onView(browsers, projectDir, (v) => v.key(key, text, modifiers)),
  "artifacts.list": ({ projectDir }) => artifacts.list(projectDir),
  "artifact.publish": ({ projectDir, name, title, entry, assets }, ctx) => {
    const sessionId = ctx.actor.kind === "session" ? ctx.actor.sessionId : null;
    const artifact = artifacts.publish({ projectDir, name, title, entry, assets, sessionId });
    bus.emit("artifact.changed", artifact);
    return { artifact, url: origin() + links.link(projectDir, name) };
  },
  "artifact.open": async ({ projectDir, name, version }) => {
    const url = origin() + links.link(projectDir, name, version);
    browsers.ensure(projectDir);
    await onView(browsers, projectDir, (v) => v.navigate(url));
    return browsers.state(projectDir, false);
  },
  "artifact.view": async ({ projectDir, name, version }) => {
    const url = origin() + links.link(projectDir, name, version);
    browsers.ensure(ARTIFACT_VIEWER);
    await onView(browsers, ARTIFACT_VIEWER, (v) => v.navigate(url));
    return browsers.state(ARTIFACT_VIEWER, false);
  },
  "artifact.thumbnail": ({ projectDir, name }) => thumbnails.get(projectDir, name),
  "artifact.link": ({ projectDir, name, version }) => ({ path: links.link(projectDir, name, version) }),
});

/** "google.com" → https, "localhost:3000" → http; deja tal cual lo que ya trae esquema. */
function withScheme(url: string): string {
  if (/^([a-z][a-z0-9+.-]*:\/\/|about:|data:|chrome:)/i.test(url)) return url;
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(url) ? `http://${url}` : `https://${url}`;
}
