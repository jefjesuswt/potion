import type { CommandContext, HandlerMap } from "../api/router.ts";
import type { PairingPinStore } from "../pairing/pairing-pin.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { NodeChannel } from "./node-channel.ts";
import type { NodeRepository } from "./node-repository.ts";
import type { RemotePermissions } from "./remote-permissions.ts";

export type NodeHandlersDeps = {
  repo: NodeRepository;
  pins: PairingPinStore;
  channel: NodeChannel;
  remotePermissions: RemotePermissions;
};

/** Handlers de gestión de nodos en el hub principal (`nodes.list`, `node.pair.create`, `node.remove`). */
export const nodeHandlers = (d: NodeHandlersDeps): HandlerMap => ({
  "nodes.list": () => d.channel.listSummaries(),
  "node.pair.create": (_p, ctx) => {
    requireHuman(ctx);
    return d.pins.create();
  },
  "node.remove": ({ nodeId }, ctx) => {
    requireHuman(ctx);
    if (!d.repo.remove(nodeId)) throw new DomainError("not_found", `Node "${nodeId}" not found.`);
    d.channel.disconnectNode(nodeId);
    d.remotePermissions.clearForNode(nodeId);
    d.channel.emitChanged();
  },
});

function requireHuman(ctx: CommandContext): void {
  if (ctx.actor.kind !== "human") throw new DomainError("forbidden", "Only the app can do this.");
}
