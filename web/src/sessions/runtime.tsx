// Runtime y máquina de una sesión suelta (LooseSessionsModel.kt): nombre,
// insignia de su color y etiqueta de la máquina con nodos.
import type { ReactElement } from "react";
import { Chip, type Tone } from "../kit/Chip.tsx";
import type { LooseSession, NodeInfo } from "./types.ts";
import { nodeOf } from "./store.ts";

export const LOOSE_RUNTIMES: LooseSession["runtime"][] = ["claude", "opencode", "agy"];
const RUNTIME_LABEL: Record<LooseSession["runtime"], string> = { claude: "Claude Code", opencode: "opencode", agy: "Antigravity" };
const RUNTIME_TONE: Record<LooseSession["runtime"], Tone> = { claude: "info", opencode: "ok", agy: "warn" };

export function runtimeLabel(runtime: LooseSession["runtime"]): string {
  return RUNTIME_LABEL[runtime] ?? runtime;
}

/** Insignia del runtime (`loose_runtime_badge`): Claude Code azul, opencode verde, Antigravity ámbar. */
export function RuntimeBadge({ runtime }: { runtime: LooseSession["runtime"] }): ReactElement {
  return <Chip text={runtimeLabel(runtime)} tone={RUNTIME_TONE[runtime] ?? "neutral"} size="small" testid="loose_runtime_badge" />;
}

export function machineLabel(nodes: NodeInfo[] | null, nodeId: string | undefined): string | null {
  if ((nodes ?? []).length === 0) return null;
  const node = nodeOf(nodes, nodeId);
  return node ? `${node.name}${node.online ? "" : " · offline"}` : "This machine";
}
