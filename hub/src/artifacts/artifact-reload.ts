import type { BrowserService } from "../browser/browser-service.ts";
import type { HubBus } from "../hub-events.ts";
import { ArtifactLinks } from "./artifact-links.ts";

/**
 * Cuando sale una versión nueva de un artefacto, las pestañas que mostraban otra versión suya (en el
 * navegador del proyecto o en el visor de artefactos) pasan a la nueva.
 */
export function reloadArtifactTabs(bus: HubBus, browsers: BrowserService, links: ArtifactLinks, origin: () => string): () => void {
  return bus.on("artifact.changed", (artifact) => {
    void (async () => {
      for (const key of browsers.projects) {
        const view = await browsers.view(key);
        for (const tab of view.state.tabs) {
          const shown = ArtifactLinks.parse(tab.url);
          if (shown?.projectDir === artifact.projectDir && shown.name === artifact.name && shown.version !== artifact.latest) {
            await view.navigateTab(tab.targetId, origin() + links.link(artifact.projectDir, artifact.name));
          }
        }
      }
    })().catch((err) => console.warn(`[artifacts] no se pudo recargar ${artifact.name}:`, (err as Error).message));
  });
}
