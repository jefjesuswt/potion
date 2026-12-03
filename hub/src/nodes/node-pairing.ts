import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import type { HttpRoute } from "../api/http-route.ts";
import type { PairingPinStore } from "../pairing/pairing-pin.ts";
import type { NodeRepository } from "./node-repository.ts";

const NodeConfigSchema = z.object({
  main: z.string().min(1),
  nodeId: z.string().min(1),
  token: z.string().min(1),
  name: z.string().min(1),
});
export type NodeConfig = z.infer<typeof NodeConfigSchema>;

const PairResponseSchema = z.object({
  nodeId: z.string().min(1),
  token: z.string().min(1),
});

/** Ruta HTTP `POST /node/pair {pin, name}` en el principal: crea el nodo y devuelve `{nodeId, token}` una sola vez. */
export function nodePairRoute(pins: PairingPinStore, repo: NodeRepository, onPaired: () => void): HttpRoute {
  return {
    method: "POST",
    path: "/node/pair",
    async handle(req) {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return Response.json({ error: "Invalid JSON body." }, { status: 400 });
      }
      const raw = (body ?? {}) as { pin?: unknown; name?: unknown };
      const pin = typeof raw.pin === "string" ? raw.pin : "";
      const name = typeof raw.name === "string" ? raw.name.trim() : "";
      if (!pin.trim()) return Response.json({ error: "PIN required." }, { status: 400 });
      if (!name || name.length > 80) return Response.json({ error: "Machine name required (1 to 80 characters)." }, { status: 400 });
      const res = pins.redeem(pin, () => repo.create(name));
      if (res.ok) {
        onPaired();
        return Response.json({ nodeId: res.value.node.id, token: res.value.token });
      }
      return Response.json(
        { error: res.locked ? "Too many attempts. Generate a new PIN." : "Invalid or expired PIN." },
        { status: res.locked ? 429 : 401 },
      );
    },
  };
}

export function nodeConfigPath(home: string): string {
  return join(home, "node.json");
}

/** Lee `$POTION_HOME/node.json` si existe; si está presente, el hub arranca en modo nodo. */
export function loadNodeConfig(home: string): NodeConfig | null {
  const path = nodeConfigPath(home);
  if (!existsSync(path)) return null;
  const parsed = NodeConfigSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
  if (!parsed.success) throw new Error(`Invalid ${path}: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
  return parsed.data;
}

/** En modo nodo el hub escucha solo en 127.0.0.1 (le habla al principal por su propio enlace saliente). */
export function listenHost(host: string, nodeConfig: NodeConfig | null): string {
  if (!nodeConfig || host === "127.0.0.1") return host;
  console.log(`Modo nodo (${nodeConfig.name}): ignorando host "${host}", escuchando solo en 127.0.0.1.`);
  return "127.0.0.1";
}

/** Guarda `node.json` con permisos 0600 (contiene el token del nodo). */
export function saveNodeConfig(home: string, config: NodeConfig): string {
  const path = nodeConfigPath(home);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(config, null, 2) + "\n", { mode: 0o600 });
  chmodSync(path, 0o600);
  return path;
}

/** Deriva la URL HTTP base del principal a partir de `ws://host:port/ws` (o `wss://...`). */
export function deriveMainHttpUrl(mainUrl: string): string {
  const u = new URL(mainUrl);
  if (u.protocol === "ws:") u.protocol = "http:";
  else if (u.protocol === "wss:") u.protocol = "https:";
  else if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error(`Unsupported main hub URL protocol: ${u.protocol}`);
  }
  return `${u.protocol}//${u.host}`;
}

/** Deriva la URL WebSocket `/node` del principal a partir de `ws://host:port/ws` (o `http://...`). */
export function deriveNodeWsUrl(mainUrl: string): string {
  const u = new URL(mainUrl);
  if (u.protocol === "http:") u.protocol = "ws:";
  else if (u.protocol === "https:") u.protocol = "wss:";
  else if (u.protocol !== "ws:" && u.protocol !== "wss:") {
    throw new Error(`Unsupported main hub URL protocol: ${u.protocol}`);
  }
  return `${u.protocol}//${u.host}/node`;
}

/** Canjea un PIN contra el hub principal y guarda `$POTION_HOME/node.json` (0600). */
export async function pairWithMain(opts: {
  main: string;
  pin: string;
  name: string;
  home: string;
  fetch?: typeof fetch;
}): Promise<NodeConfig> {
  const name = opts.name.trim();
  if (!name) throw new Error("Machine name is required.");
  const httpBase = deriveMainHttpUrl(opts.main);
  const res = await (opts.fetch ?? fetch)(`${httpBase}/node/pair`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pin: opts.pin, name }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(body.error ?? `Pairing failed (HTTP ${res.status}).`);
  const parsed = PairResponseSchema.parse(body);
  const config: NodeConfig = { main: opts.main, nodeId: parsed.nodeId, token: parsed.token, name };
  saveNodeConfig(opts.home, config);
  return config;
}

/** Parsea `potion-hub node pair <ws://principal/ws> <PIN> [--name laptop]`. Devuelve null si no es subcomando `node`. */
export function parseNodePairArgs(argv: string[], defaultName: string): { main: string; pin: string; name: string } | null {
  if (argv[0] !== "node") return null;
  if (argv[1] !== "pair") {
    throw new Error("Usage: potion-hub node pair <ws://main-hub/ws> <PIN> [--name <machine-name>]");
  }
  const positional: string[] = [];
  let name = defaultName;
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--name") {
      const next = argv[++i];
      if (!next) throw new Error("Missing value for --name.");
      name = next;
    } else if (arg.startsWith("--name=")) {
      name = arg.slice("--name=".length);
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length < 2) {
    throw new Error("Usage: potion-hub node pair <ws://main-hub/ws> <PIN> [--name <machine-name>]");
  }
  return { main: positional[0]!, pin: positional[1]!, name };
}
