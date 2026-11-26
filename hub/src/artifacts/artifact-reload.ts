import type { BrowserService } from "../browser/browser-service.ts";
import type { HubBus } from "../hub-events.ts";
import { ArtifactLinks } from "./artifact-links.ts";

/**
 * Cuando sale una versión nueva de un artefacto, las pestañas del navegador de ese proyecto que
 * mostraban otra versión suya pasan a la nueva (la app y el agente ven lo mismo).
 */
export function reloadArtifactTabs(bus: HubBus, browsers: BrowserService, links: ArtifactLinks, origin: () => string): () => void {
  return bus.on("artifact.changed", (artifact) => {
    if (!browsers.projects.includes(artifact.projectDir)) return;
    void (async () => {
      const view = await browsers.view(artifact.projectDir);
      for (const tab of view.state.tabs) {
        const shown = ArtifactLinks.parse(tab.url);
        if (shown?.projectDir === artifact.projectDir && shown.name === artifact.name && shown.version !== artifact.latest) {
          await view.navigateTab(tab.targetId, origin() + links.link(artifact.projectDir, artifact.name));
        }
      }
    })().catch((err) => console.warn(`[artifacts] no se pudo recargar ${artifact.name}:`, (err as Error).message));
  });
}
