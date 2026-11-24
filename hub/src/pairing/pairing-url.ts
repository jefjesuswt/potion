import { networkInterfaces } from "node:os";
import QRCode from "qrcode";

export type ReachableWsUrl = { wsUrl: string; isLocalOnly: boolean };

/**
 * Elige la URL WebSocket más útil para que otro dispositivo (p. ej. el móvil) alcance el hub:
 * 1) `push.hubUrl` si está configurado; 2) el `host` si es concreto; 3) IP de Tailscale (100.64/10);
 * 4) IP privada LAN; 5) `127.0.0.1`.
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
  const addrs: string[] = [];
  for (const list of Object.values(ifaces)) {
    for (const info of list ?? []) {
      if (info.family === "IPv4" && !info.internal) addrs.push(info.address);
    }
  }
  return addrs.find(isTailscaleIpv4) ?? addrs.find(isPrivateLanIpv4) ?? addrs[0];
}

function isTailscaleIpv4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return a === 100 && b !== undefined && b >= 64 && b <= 127;
}

function isPrivateLanIpv4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || (a === 172 && b !== undefined && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export function buildPairingUri(wsUrl: string, token: string): string {
  return `potion://pair?url=${encodeURIComponent(wsUrl)}&token=${encodeURIComponent(token)}`;
}

export async function renderTerminalQr(text: string): Promise<string> {
  return QRCode.toString(text, { type: "terminal", small: true });
}
