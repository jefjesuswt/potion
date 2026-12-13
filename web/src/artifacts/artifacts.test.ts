// J6 (artifacts.md): orden de la galería, pie de cada tarjeta, ruta del visor,
// store contra un hub falso y la portada/barra lateral que llevan a la galería.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { setHubRequest } from "../client/hub-request.ts";
import { artifactCaption } from "./ArtifactsScreen.tsx";
import { ARTIFACT_SANDBOX } from "./ArtifactViewer.tsx";
import { folderName, upsertArtifact, useArtifacts, viewerPath, type Artifact } from "./store.ts";

const MIN = 60_000;
const NOW = 1_800_000_000_000;
const art = (name: string, latest: number, at: number, projectDir = "/home/u/demo-app"): Artifact => ({
  projectDir,
  name,
  title: name[0]!.toUpperCase() + name.slice(1),
  entry: "index.html",
  latest,
  versions: Array.from({ length: latest }, (_, i) => ({ version: i + 1, createdAt: at - (latest - 1 - i) * MIN, sessionId: null })),
});

describe("artifacts (J6)", () => {
  test("caption: version, project folder and relative time", () => {
    expect(artifactCaption(art("hola", 4, NOW - 31 * MIN), NOW)).toBe("v4 · demo-app · 31 min ago");
    expect(folderName("/home/u/demo-app/")).toBe("demo-app");
  });

  test("a new version replaces the old one and goes first", () => {
    const list = [art("hola", 1, NOW - 10 * MIN), art("demo", 2, NOW - 60 * MIN)];
    const next = upsertArtifact(list, art("demo", 3, NOW));
    expect(next.map((a) => `${a.name}@${a.latest}`)).toEqual(["demo@3", "hola@1"]);
  });

  test("viewer route lives under /gallery (the hub owns /artifacts/)", () => {
    expect(viewerPath({ projectDir: "/a b/x", name: "hola" })).toBe("/gallery/view?project=%2Fa%20b%2Fx&name=hola");
  });

  test("iframe never gets allow-same-origin (opaque origin, no hub token)", () => {
    expect(ARTIFACT_SANDBOX).not.toContain("allow-same-origin");
    expect(ARTIFACT_SANDBOX).toContain("allow-scripts");
  });

  test("store lists every project, newest first, with previews; all failing is an error", async () => {
    const calls: string[] = [];
    setHubRequest(async <T,>(type: string, p?: unknown): Promise<T> => {
      const { projectDir, name } = p as { projectDir: string; name?: string };
      calls.push(`${type}:${projectDir}`);
      if (type === "artifacts.list") return (projectDir === "/p1" ? [art("old", 1, NOW - 99 * MIN, "/p1")] : [art("hola", 4, NOW, "/p2")]) as T;
      if (type === "artifact.thumbnail") return (name === "hola" ? { version: 4, data: "AAAA" } : null) as T;
      throw new Error("unexpected");
    });
    await useArtifacts.getState().load(["/p1", "/p2", "/p1", ""]);
    await new Promise((r) => setTimeout(r, 0));
    const s = useArtifacts.getState();
    expect(s.items?.map((a) => a.name)).toEqual(["hola", "old"]);
    expect(calls.filter((c) => c.startsWith("artifacts.list"))).toEqual(["artifacts.list:/p1", "artifacts.list:/p2"]);
    expect(s.previews["/p2\nhola"]).toEqual({ version: 4, src: "data:image/png;base64,AAAA" });
    expect(s.previews["/p1\nold"]).toBeUndefined();

    setHubRequest(async () => Promise.reject(new Error("Not connected to hub")));
    await useArtifacts.getState().load(["/p1"]);
    expect(useArtifacts.getState().error).toBe("Not connected to hub");
    setHubRequest(null);
  });

  test("home header and sidebar lead to the gallery", () => {
    const shortcuts = readFileSync(new URL("../home/HomeShortcuts.tsx", import.meta.url), "utf8");
    expect(shortcuts).toContain('testid="home_artifacts"');
    expect(shortcuts).toContain('navigate("/gallery")');
    const sidebar = readFileSync(new URL("../shell/Sidebar.tsx", import.meta.url), "utf8");
    expect(sidebar).toContain('{ to: "/gallery", label: "Artifacts", icon: "file", testid: "nav_artifacts" }');
  });
});
