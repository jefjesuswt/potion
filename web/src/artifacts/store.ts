// Artifacts (artifacts.md): las páginas que publicaron los agentes en los
// proyectos de tus sesiones, sus vistas previas y las versiones nuevas
// (`artifact.changed`). Un store por dominio, como sessions/store.ts.
import { create } from "zustand";
import { hubRequest } from "../client/hub-request.ts";

export interface ArtifactVersion { version: number; createdAt: number; sessionId: string | null }
export interface Artifact {
  projectDir: string;
  name: string;
  title: string;
  entry: string;
  latest: number;
  versions: ArtifactVersion[];
}
export interface Preview { version: number; src: string }

export const keyOf = (a: Pick<Artifact, "projectDir" | "name">): string => `${a.projectDir}\n${a.name}`;
export const folderName = (dir: string): string => dir.replace(/\/+$/, "").split("/").pop() || dir;
const publishedAt = (a: Artifact): number => a.versions.at(-1)?.createdAt ?? 0;

/** La versión nueva va arriba y sustituye a la vieja; el resto, la más nueva primero. */
export function upsertArtifact(list: Artifact[], a: Artifact): Artifact[] {
  return [a, ...list.filter((x) => keyOf(x) !== keyOf(a))].sort((x, y) => publishedAt(y) - publishedAt(x));
}

/** Ruta del visor (la web no puede usar `/artifacts/…`: son los enlaces firmados del hub). */
export const viewerPath = (a: Pick<Artifact, "projectDir" | "name">): string =>
  `/gallery/view?project=${encodeURIComponent(a.projectDir)}&name=${encodeURIComponent(a.name)}`;

interface ArtifactsState {
  items: Artifact[] | null;
  previews: Record<string, Preview>;
  error: string | null;
  load: (projectDirs: string[]) => Promise<void>;
  changed: (a: Artifact) => void;
}

export const useArtifacts = create<ArtifactsState>((set, get) => {
  const preview = async (a: Artifact): Promise<void> => {
    if (get().previews[keyOf(a)]?.version === a.latest) return;
    const t = await hubRequest<{ version: number; data: string } | null>("artifact.thumbnail", { projectDir: a.projectDir, name: a.name }).catch(() => null);
    if (!t) return;
    set((s) => ({ previews: { ...s.previews, [keyOf(a)]: { version: t.version, src: `data:image/png;base64,${t.data}` } } }));
  };
  return {
    items: null,
    previews: {},
    error: null,
    load: async (projectDirs) => {
      const dirs = [...new Set(projectDirs.filter((d) => d.trim()))];
      // Un proyecto que falla no tapa a los demás; si fallan todos, es un error.
      const results = await Promise.allSettled(dirs.map((projectDir) => hubRequest<Artifact[]>("artifacts.list", { projectDir })));
      const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
      if (failed && results.every((r) => r.status === "rejected")) {
        const e: unknown = failed.reason;
        set({ error: e instanceof Error ? e.message : String(e), items: get().items ?? [] });
        return;
      }
      const items = results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])).sort((x, y) => publishedAt(y) - publishedAt(x));
      set({ items, error: null });
      items.forEach((a) => void preview(a));
    },
    changed: (a) => {
      set((s) => ({ items: upsertArtifact(s.items ?? [], a) }));
      void preview(a);
    },
  };
});
