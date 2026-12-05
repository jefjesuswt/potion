import { BUILD, isCompiledBinary } from "../deploy/build-info.ts";
import { hubBinaryUrl, installFromMain, ownBinarySha256 } from "../deploy/hub-binary.ts";
import type { RestartCoordinator } from "../deploy/restart-coordinator.ts";
import type { DeployLauncher } from "../deploy/deploy-launcher.ts";
import type { NodeChannel } from "../nodes/node-channel.ts";
import type { NodeUpdateResult } from "../protocol/index.ts";
import { ApiError, type HandlerMap } from "./router.ts";

const NODE_UPDATE_TIMEOUT_MS = 10 * 60_000;

export type DeployHandlersDeps = {
  restart: Pick<RestartCoordinator, "request">;
  /** Hub principal: sus nodos. */
  nodes?: Pick<NodeChannel, "listSummaries" | "call">;
  /** Nodo: a qué principal y con qué token pide el binario. */
  node?: { main: string; token: string };
  /** El botón «Actualizar» (solo donde haya clon de despliegue). */
  launcher: Pick<DeployLauncher, "info" | "check" | "start">;
};

/** `hub.restart`, `nodes.update` (principal) y `hub.selfUpdate` (nodo): docs/decisions/0050-autodespliegue.md. */
export const deployHandlers = (d: DeployHandlersDeps): HandlerMap => ({
  "hub.restart": ({ whenIdle }) => d.restart.request(whenIdle),
  "deploy.status": () => d.launcher.info(),
  "deploy.check": () => d.launcher.check(),
  "deploy.start": ({ desktop }) => {
    try {
      d.launcher.start(desktop);
    } catch (err) {
      throw new ApiError("invalid", err instanceof Error ? err.message : String(err));
    }
    return { started: true as const };
  },
  "nodes.update": async () => {
    if (!d.nodes) throw new ApiError("invalid", "Only the main hub updates nodes.");
    if (!isCompiledBinary()) throw new ApiError("invalid", "This hub runs from source: there is no binary for the nodes.");
    const sha256 = await ownBinarySha256();
    const nodes = d.nodes;
    return Promise.all(
      nodes.listSummaries().map(async (n): Promise<NodeUpdateResult> => {
        if (!n.online) return { nodeId: n.id, name: n.name, result: "offline" };
        try {
          const r = (await nodes.call(n.id, "hub.selfUpdate", { sha256, commit: BUILD.commit }, NODE_UPDATE_TIMEOUT_MS)) as { commit: string };
          return { nodeId: n.id, name: n.name, result: "updated", commit: r.commit };
        } catch (err) {
          return { nodeId: n.id, name: n.name, result: "failed", error: err instanceof Error ? err.message : String(err) };
        }
      }),
    );
  },
  "hub.selfUpdate": async ({ sha256, commit }) => {
    if (!d.node) throw new ApiError("forbidden", "Only a node updates itself from its main hub.");
    await installFromMain({ url: hubBinaryUrl(d.node.main), token: d.node.token, sha256 });
    d.restart.request(true);
    return { commit };
  },
});
