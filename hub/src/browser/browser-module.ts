import { randomBytes } from "node:crypto";
import { join } from "node:path";
import type { HttpRoute } from "../api/http-route.ts";
import { ArtifactLinks } from "../artifacts/artifact-links.ts";
import { reloadArtifactTabs } from "../artifacts/artifact-reload.ts";
import { ArtifactStore } from "../artifacts/artifact-store.ts";
import { ArtifactThumbnails, chromiumScreenshot, type Screenshot } from "../artifacts/artifact-thumbnails.ts";
import type { HubBus } from "../hub-events.ts";
import { browserMcp, type StdioMcp } from "./browser-mcp.ts";
import { BrowserService } from "./browser-service.ts";
import type { Cdp } from "./cdp-client.ts";
import { launchHeadlessChromium, type LaunchChromium } from "./chromium-process.ts";

export type BrowserModuleOptions = {
  home: string;
  bus: HubBus;
  /** Origen HTTP del hub desde su propia máquina; se conoce cuando arranca el servidor. */
  origin: () => string;
  launch?: LaunchChromium;
  connect?: (port: number) => Promise<Cdp>;
  screenshot?: Screenshot;
};

/** Arma navegador compartido + artefactos y devuelve lo que la raíz de composición necesita. */
export function createBrowserModule(o: BrowserModuleOptions) {
  const browsers = new BrowserService({ launch: o.launch ?? launchHeadlessChromium, profilesDir: join(o.home, "browser"), bus: o.bus, connect: o.connect });
  const artifacts = new ArtifactStore();
  // ponytail: secreto por proceso, como la evidencia: al reiniciar el hub caducan los enlaces.
  const links = new ArtifactLinks({ store: artifacts, secret: randomBytes(32).toString("hex") });
  reloadArtifactTabs(o.bus, browsers, links, o.origin);
  const thumbnails = new ArtifactThumbnails(
    artifacts,
    (dir, name) => o.origin() + links.link(dir, name),
    o.screenshot ?? chromiumScreenshot(join(o.home, "browser", "thumbnails")),
  );
  // La vista previa se hace al publicar, así la galería no espera a Chromium.
  o.bus.on("artifact.changed", (a) => void thumbnails.get(a.projectDir, a.name), { deferred: true });
  return {
    browsers,
    artifacts,
    links,
    thumbnails,
    routes: [links.route()] as HttpRoute[],
    /** Para LaunchSpecBuilder: sin Chromium la sesión arranca igual, sin navegador. */
    sessionMcp: (projectDir: string): StdioMcp | null => {
      try {
        return browserMcp(browsers.ensure(projectDir));
      } catch (err) {
        console.warn(`[browser] sin navegador para ${projectDir}: ${(err as Error).message}`);
        return null;
      }
    },
  };
}
