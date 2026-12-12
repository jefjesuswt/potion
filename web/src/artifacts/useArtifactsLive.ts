// Carga los artefactos de los proyectos de tus sesiones y escucha las
// versiones nuevas mientras la galería o el visor están abiertos.
import { useEffect } from "react";
import { useHub } from "../client/context.tsx";
import { useConnection } from "../state/connection.ts";
import { useLoadSessions } from "../shell/useLoadSessions.ts";
import { useSessions } from "../sessions/store.ts";
import { useArtifacts, type Artifact } from "./store.ts";

export function useArtifactsLive(): void {
  useLoadSessions();
  const client = useHub();
  const connected = useConnection((s) => s.kind === "connected");
  const dirs = useSessions((s) => [...new Set(s.sessions.map((x) => x.projectDir))].sort().join("\n"));
  const loaded = useSessions((s) => s.loaded);
  useEffect(() => {
    if (loaded && connected) void useArtifacts.getState().load(dirs ? dirs.split("\n") : []);
  }, [dirs, loaded, connected]);
  useEffect(
    () =>
      client.subscribe((msg) => {
        if (msg.type === "artifact.changed") useArtifacts.getState().changed(msg.payload as Artifact);
      }),
    [client],
  );
}
