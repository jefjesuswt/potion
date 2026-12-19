// Visor de un artefacto (ArtifactViewer.kt): la página a pantalla completa en un
// iframe aislado (sin allow-same-origin: origen opaco, sin el token del hub).
// Cuando el agente publica otra versión, la cabecera y la página pasan solas.
import { useEffect, useState, type ReactElement } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { hubRequest } from "../client/hub-request.ts";
import { errorText } from "../browser/types.ts";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { useSessions } from "../sessions/store.ts";
import { isAgentSession, type SessionSummary } from "../sessions/types.ts";
import { keyOf, useArtifacts } from "./store.ts";
import { useArtifactsLive } from "./useArtifactsLive.ts";
import "./artifacts.css";

export const ARTIFACT_SANDBOX = "allow-scripts allow-forms allow-modals allow-popups";

/** Dónde enseñar el navegador del proyecto: tu sesión más reciente en él (las de agentes no tienen panel). */
export function browserSession(sessions: SessionSummary[], projectDir: string): SessionSummary | null {
  const own = sessions.filter((s) => s.projectDir === projectDir && !isAgentSession(s));
  return own.reduce<SessionSummary | null>((a, b) => (a && a.updatedAt >= b.updatedAt ? a : b), null);
}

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
  const navigate = useNavigate();
  const session = useSessions((s) => browserSession(s.sessions, projectDir));
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const openInBrowser = async (sessionId: string) => {
    setOpening(true);
    setOpenError(null);
    try {
      await hubRequest("artifact.open", { projectDir, name });
      navigate(`/session/${encodeURIComponent(sessionId)}`, { state: { panel: "browser" } });
    } catch (e) {
      setOpenError(errorText(e));
      setOpening(false);
    }
  };
  const missing = items !== null && !artifact;
  const title = artifact ? `${artifact.title} · v${artifact.latest}` : "Artifact";
  return (
    <main data-testid="artifact_viewer" className="artifact-viewer">
      <ScreenHeader
        title={title}
        back="/gallery"
        actions={
          artifact && session && (
            <IconButton label="Open in browser" testid="artifact_open_in_browser" size={44} fill="surface" disabled={opening} onClick={() => void openInBrowser(session.id)}>
              <Icon name="globe" size={18} />
            </IconButton>
          )
        }
      />
      {openError && <p className="artifacts__hint artifacts__hint--err" role="alert" data-testid="artifact_browser_error">Couldn&apos;t open it in the browser. {openError}</p>}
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
