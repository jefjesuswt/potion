// Lo que el panel del agente pide al hub mientras está abierto (panel-agente.md):
// plan, comandos en segundo plano, artefactos de la sesión y sus MCP; vivos por WS.
import { useEffect, useState } from "react";
import { upsertArtifact, type Artifact } from "../artifacts/store.ts";
import { useHub } from "../client/context.tsx";
import { hubRequest } from "../client/hub-request.ts";
import { useConnection } from "../state/connection.ts";
import type { PlanReview } from "../requests/types.ts";
import type { BackgroundCommand } from "../terminal/commands.ts";

export interface McpConnector {
  name: string;
  status: string;
}

export interface PanelData {
  plan: PlanReview | null;
  /** Los de esta sesión. */
  commands: BackgroundCommand[];
  outputs: Artifact[];
  connectors: McpConnector[];
}

const asArray = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** El plan más reciente de la sesión. */
export function latestPlan(plans: PlanReview[]): PlanReview | null {
  return plans.reduce<PlanReview | null>((a, b) => (a && a.updatedAt >= b.updatedAt ? a : b), null);
}

/** Artefactos con alguna versión publicada por la sesión (`outputs_of` de GPUI). */
export function outputsOf(artifacts: Artifact[], sessionId: string): Artifact[] {
  return artifacts.filter((a) => a.versions.some((v) => v.sessionId === sessionId));
}

export function usePanelData(sessionId: string, projectDir: string): PanelData {
  const client = useHub();
  const connected = useConnection((s) => s.kind === "connected");
  const [plans, setPlans] = useState<PlanReview[]>([]);
  const [commands, setCommands] = useState<BackgroundCommand[]>([]);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [connectors, setConnectors] = useState<McpConnector[]>([]);

  useEffect(() => {
    setPlans([]);
    setCommands([]);
    setArtifacts([]);
    setConnectors([]);
  }, [sessionId, projectDir]);

  // También al reconectar: los avisos de mientras tanto se perdieron y, si el hub
  // se reinició, sus comandos ya no existen. Lo que había se queda hasta que conteste.
  useEffect(() => {
    if (!connected) return;
    let alive = true;
    const ask = <T,>(type: Parameters<typeof hubRequest>[0], payload: unknown, set: (v: T[]) => void) =>
      void hubRequest(type, payload).then(
        (v) => alive && set(asArray<T>(v)),
        () => undefined,
      );
    ask("plans.list", { sessionId }, setPlans);
    ask("commands.list", {}, setCommands);
    ask("session.connectors", { sessionId }, setConnectors);
    if (projectDir) ask("artifacts.list", { projectDir }, setArtifacts);
    return () => {
      alive = false;
    };
  }, [connected, sessionId, projectDir]);

  useEffect(
    () => client.subscribe((msg) => {
      if (msg.type === "plan.changed") {
        const p = msg.payload as PlanReview;
        if (p.sessionId === sessionId) setPlans((cur) => [p, ...cur.filter((x) => x.id !== p.id)]);
      }
      if (msg.type === "command.changed") {
        const c = msg.payload as BackgroundCommand;
        setCommands((cur) => [c, ...cur.filter((x) => x.sessionId !== c.sessionId || x.commandId !== c.commandId)]);
      }
      if (msg.type === "artifact.changed") {
        const a = msg.payload as Artifact;
        if (a.projectDir === projectDir) setArtifacts((cur) => upsertArtifact(cur, a));
      }
      if (msg.type === "session.connectors") {
        const c = msg.payload as { sessionId: string; connectors: McpConnector[] };
        if (c.sessionId === sessionId) setConnectors(c.connectors);
      }
    }),
    [client, sessionId, projectDir],
  );

  return {
    plan: latestPlan(plans),
    commands: commands.filter((c) => c.sessionId === sessionId),
    outputs: outputsOf(artifacts, sessionId),
    connectors,
  };
}
