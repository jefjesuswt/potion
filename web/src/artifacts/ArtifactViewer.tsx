// Visor de un artefacto (ArtifactViewer.kt): la página a pantalla completa en un
// iframe aislado (sin allow-same-origin: origen opaco, sin el token del hub).
// Cuando el agente publica otra versión, la cabecera y la página pasan solas.
import { useEffect, useState, type ReactElement } from "react";
import { useSearchParams } from "react-router-dom";
import { hubRequest } from "../client/hub-request.ts";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { keyOf, useArtifacts } from "./store.ts";
import { useArtifactsLive } from "./useArtifactsLive.ts";
import "./artifacts.css";

export const ARTIFACT_SANDBOX = "allow-scripts allow-forms allow-modals allow-popups";

export function ArtifactViewer(): ReactElement {
  useArtifactsLive();
  const [params] = useSearchParams();
  const projectDir = params.get("project") ?? "";
  const name = params.get("name") ?? "";
  const items = useArtifacts((s) => s.items);
  const artifact = items?.find((a) => keyOf(a) === keyOf({ projectDir, name })) ?? null;
  const latest = artifact?.latest ?? 0;
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!latest) return;
    let live = true;
    hubRequest<{ path: string }>("artifact.link", { projectDir, name, version: latest })
      .then((r) => live && (setUrl(r.path), setError(null)))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [projectDir, name, latest]);
  const missing = items !== null && !artifact;
  const title = artifact ? `${artifact.title} · v${artifact.latest}` : "Artifact";
  return (
    <main data-testid="artifact_viewer" className="artifact-viewer">
      <ScreenHeader title={title} back="/gallery" />
      <div className="artifact-viewer__frame">
        {url && !missing ? (
          <iframe key={url} data-testid="artifact_screen" title={title} src={url} sandbox={ARTIFACT_SANDBOX} referrerPolicy="no-referrer" />
        ) : (
          <p data-testid="artifact_opening" className="artifacts__hint">
            {missing ? "Artifact not found." : (error ?? "Opening…")}
          </p>
        )}
      </div>
    </main>
  );
}
