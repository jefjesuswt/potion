// Galería de artefactos (ArtifactsScreen.kt): las páginas que publicaron los
// agentes, con su vista previa; un toque abre el visor (artifacts.md).
import type { ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { EmptyState } from "../kit/EmptyState.tsx";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { relativeTime } from "../sessions/types.ts";
import { folderName, keyOf, useArtifacts, viewerPath, type Artifact, type Preview } from "./store.ts";
import { useArtifactsLive } from "./useArtifactsLive.ts";
import "./artifacts.css";

/** «v4 · demo-app · 31 min ago» */
export function artifactCaption(a: Artifact, now: number): string {
  const at = a.versions.at(-1)?.createdAt;
  return [`v${a.latest}`, folderName(a.projectDir), at ? relativeTime(at, now) : ""].filter(Boolean).join(" · ");
}

export function ArtifactsScreen(): ReactElement {
  useArtifactsLive();
  const { items, previews, error } = useArtifacts();
  const navigate = useNavigate();
  const now = Date.now();
  return (
    <main data-testid="artifacts_screen" className="artifacts">
      <ScreenHeader title="Artifacts" back="/" backPhoneOnly />
      <p className="artifacts__lead">Web pages your agents published</p>
      {error ? (
        <p data-testid="artifacts_error" className="artifacts__hint artifacts__hint--err" role="alert">
          Could not load artifacts. {error}
        </p>
      ) : items === null ? (
        <p data-testid="artifacts_loading" className="artifacts__hint">
          Loading artifacts…
        </p>
      ) : items.length === 0 ? (
        <EmptyState testid="artifacts_empty" title="No artifacts yet" text="Agents publish web pages with artifact_publish. They show up here." />
      ) : (
        <div data-testid="artifacts_grid" className="artifacts__grid">
          {items.map((a) => (
            <ArtifactCard key={keyOf(a)} artifact={a} preview={previews[keyOf(a)]} now={now} onOpen={() => navigate(viewerPath(a))} />
          ))}
        </div>
      )}
    </main>
  );
}

function ArtifactCard({ artifact: a, preview, now, onOpen }: { artifact: Artifact; preview?: Preview; now: number; onOpen: () => void }): ReactElement {
  return (
    <button type="button" className="artifact-card" data-testid={`artifact_card:${folderName(a.projectDir)}/${a.name}`} onClick={onOpen}>
      <span className="artifact-card__preview">
        {preview ? <img src={preview.src} alt="" /> : <span className="artifact-card__none">No preview yet</span>}
      </span>
      <span className="artifact-card__body">
        <span className="artifact-card__title">{a.title}</span>
        <span className="artifact-card__meta">{artifactCaption(a, now)}</span>
      </span>
    </button>
  );
}
