import { networkInterfaces } from "node:os";
import QRCode from "qrcode";

export type ReachableWsUrl = { wsUrl: string; isLocalOnly: boolean };

/**
 * Elige la URL WebSocket más útil para que otro dispositivo (p. ej. el móvil) alcance el hub:
 * 1) `push.hubUrl` si está configurado; 2) el `host` si es concreto; 3) IP de Tailscale (100.64/10);
 * 4) IP privada LAN (192.168 > 10 > 172.16/12), ignorando VPN y adaptadores virtuales; 5) `127.0.0.1`.
 */
export function resolveReachableWsUrl(opts: {
  host: string;
  port: number;
  pushHubUrl?: string;
  interfaces?: ReturnType<typeof networkInterfaces>;
}): ReachableWsUrl {
  const isLocalOnly = opts.host === "127.0.0.1" || opts.host === "::1" || opts.host === "localhost";
  if (opts.pushHubUrl) {
    const clean = opts.pushHubUrl.replace(/\/+$/, "");
    const ws = clean.startsWith("https://")
      ? "wss://" + clean.slice("https://".length)
      : clean.startsWith("http://")
        ? "ws://" + clean.slice("http://".length)
        : clean;
    return { wsUrl: ws.endsWith("/ws") ? ws : `${ws}/ws`, isLocalOnly };
  }
  if (!isLocalOnly && opts.host !== "0.0.0.0" && opts.host !== "::") {
    return { wsUrl: `ws://${opts.host}:${opts.port}/ws`, isLocalOnly: false };
  }
  const ip = pickReachableIpv4(opts.interfaces ?? networkInterfaces());
  return { wsUrl: `ws://${ip ?? "127.0.0.1"}:${opts.port}/ws`, isLocalOnly };
}

function pickReachableIpv4(ifaces: ReturnType<typeof networkInterfaces>): string | undefined {
  const all: string[] = [];
  const lan: string[] = [];
  for (const [name, list] of Object.entries(ifaces)) {
    for (const info of list ?? []) {
      if (info.family !== "IPv4" || info.internal) continue;
      all.push(info.address);
      if (!VIRTUAL_IFACE.test(name)) lan.push(info.address);
    }
  }
  return all.find(isTailscaleIpv4) ?? LAN_RANGES.map((r) => lan.find(r)).find(Boolean) ?? lan[0] ?? all[0];
}

/** VPN (NordLynx, OpenVPN, WireGuard…) y adaptadores virtuales (WSL, Hyper-V, Docker, VMs): el móvil no los alcanza. */
// ponytail: heurística por nombre; si falla en alguna máquina, fija `host` o `push.hubUrl` en config.yaml.
const VIRTUAL_IFACE = /nord|vpn|wireguard|\bwg\d|\btun|\btap|utun|zerotier|wsl|vethernet|hyper-v|docker|\bbr-|virtualbox|vmware|vboxnet|veth/i;

const LAN_RANGES: ((ip: string) => boolean)[] = [
  (ip) => ip.startsWith("192.168."),
  (ip) => ip.startsWith("10."),
  (ip) => {
    const [a, b] = ip.split(".").map(Number);
    return a === 172 && b !== undefined && b >= 16 && b <= 31;
  },
];

function isTailscaleIpv4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return a === 100 && b !== undefined && b >= 64 && b <= 127;
}

/**
 * URL http(s) del hub para los botones del push (POST /push/permission): la `push.hubUrl`
 * configurada o, sin sección push, la misma dirección que alcanza el teléfono (nunca 0.0.0.0).
 */
export function resolveReachableHttpUrl(opts: { host: string; port: number; pushHubUrl?: string; interfaces?: ReturnType<typeof networkInterfaces> }): string {
  if (opts.pushHubUrl) return opts.pushHubUrl.replace(/\/+$/, "");
  return resolveReachableWsUrl(opts)
    .wsUrl.replace(/^wss:\/\//, "https://")
    .replace(/^ws:\/\//, "http://")
    .replace(/\/ws$/, "");
}

export function buildPairingUri(wsUrl: string, token: string): string {
  return `potion://pair?url=${encodeURIComponent(wsUrl)}&token=${encodeURIComponent(token)}`;
}

export async function renderTerminalQr(text: string): Promise<string> {
  return QRCode.toString(text, { type: "terminal", small: true });
}
