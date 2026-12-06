import { afterEach, describe, expect, test } from "bun:test";
import { PairingPinStore } from "../src/pairing/pairing-pin.ts";
import { buildPairingUri, renderTerminalQr, resolveReachableHttpUrl, resolveReachableWsUrl } from "../src/pairing/pairing-url.ts";
import { startTestHub } from "./fakes/fixtures.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;

let current: TestHub | undefined;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = undefined;
});

describe("pairing", () => {
  test("PairingPinStore genera PINs de 6 dígitos de un solo uso y bloquea tras 5 fallos", () => {
    let now = 1_000;
    const store = new PairingPinStore("tok_abc", () => now);
    const { pin, expiresAt } = store.create(60_000);
    expect(pin).toMatch(/^\d{6}$/);
    expect(expiresAt).toBe(61_000);

    expect(store.exchange(pin)).toEqual({ ok: true, token: "tok_abc" });
    // Un solo uso: repetir el mismo PIN falla
    expect(store.exchange(pin)).toEqual({ ok: false, locked: false });

    // Caducado
    const expired = store.create(1_000);
    now += 1_500;
    expect(store.exchange(expired.pin)).toEqual({ ok: false, locked: false });

    // 5 fallos seguidos -> bloqueo temporal (2 previos + 2 aquí = 4; el 5.º bloquea)
    for (let i = 0; i < 2; i += 1) {
      expect(store.exchange("000000")).toEqual({ ok: false, locked: false });
    }
    // Ya van 5 fallos acumulados (2 de arriba + 3 del bucle)
    expect(store.exchange("000000")).toEqual({ ok: false, locked: true });
    const fresh = store.create(10 * 60_000);
    expect(store.exchange(fresh.pin)).toEqual({ ok: false, locked: true });
    now += 5 * 60_000 + 1;
    expect(store.exchange(fresh.pin)).toEqual({ ok: true, token: "tok_abc" });
  });

  test("resolveReachableWsUrl prioriza push.hubUrl, luego Tailscale y luego LAN", () => {
    const ifaces = {
      lo: [{ address: "127.0.0.1", netmask: "255.0.0.0", family: "IPv4" as const, mac: "", internal: true, cidr: null }],
      eth0: [{ address: "192.168.1.42", netmask: "255.255.255.0", family: "IPv4" as const, mac: "", internal: false, cidr: null }],
      tailscale0: [{ address: "100.88.12.5", netmask: "255.192.0.0", family: "IPv4" as const, mac: "", internal: false, cidr: null }],
    };
    expect(resolveReachableWsUrl({ host: "0.0.0.0", port: 7317, interfaces: ifaces })).toEqual({
      wsUrl: "ws://100.88.12.5:7317/ws",
      isLocalOnly: false,
    });
    expect(
      resolveReachableWsUrl({ host: "127.0.0.1", port: 7317, pushHubUrl: "http://100.1.2.3:7317", interfaces: ifaces }),
    ).toEqual({
      wsUrl: "ws://100.1.2.3:7317/ws",
      isLocalOnly: true,
    });
    expect(
      resolveReachableWsUrl({
        host: "0.0.0.0",
        port: 7317,
        interfaces: { eth0: ifaces.eth0 },
      }).wsUrl,
    ).toBe("ws://192.168.1.42:7317/ws");
  });

  test("resolveReachableHttpUrl: sin push.hubUrl usa la IP que alcanza el teléfono, nunca 0.0.0.0", () => {
    const ifaces = {
      lo: [{ address: "127.0.0.1", netmask: "255.0.0.0", family: "IPv4" as const, mac: "", internal: true, cidr: null }],
      eth0: [{ address: "192.168.1.42", netmask: "255.255.255.0", family: "IPv4" as const, mac: "", internal: false, cidr: null }],
      tailscale0: [{ address: "100.88.12.5", netmask: "255.192.0.0", family: "IPv4" as const, mac: "", internal: false, cidr: null }],
    };
    // Host por defecto (127.0.0.1, el de una máquina sin sección push): Tailscale, no localhost.
    expect(resolveReachableHttpUrl({ host: "127.0.0.1", port: 7317, interfaces: ifaces })).toBe("http://100.88.12.5:7317");
    // Escuchando en 0.0.0.0: los botones no pueden apuntar a 0.0.0.0.
    expect(resolveReachableHttpUrl({ host: "0.0.0.0", port: 7317, interfaces: ifaces })).toBe("http://100.88.12.5:7317");
    // Con push.hubUrl se respeta tal cual (sin barra final).
    expect(resolveReachableHttpUrl({ host: "0.0.0.0", port: 7317, pushHubUrl: "http://100.1.2.3:7317/", interfaces: ifaces })).toBe(
      "http://100.1.2.3:7317",
    );
  });

  test("resolveReachableWsUrl ignora VPN y adaptadores virtuales y prefiere 192.168", () => {
    const v4 = (address: string) => [{ address, netmask: "255.255.255.0", family: "IPv4" as const, mac: "", internal: false, cidr: null }];
    const ifaces = {
      NordLynx: v4("10.5.0.2"),
      "vEthernet (WSL (Hyper-V firewall))": v4("172.28.64.1"),
      Ethernet: v4("192.168.100.7"),
    };
    expect(resolveReachableWsUrl({ host: "0.0.0.0", port: 7393, interfaces: ifaces }).wsUrl).toBe("ws://192.168.100.7:7393/ws");
    // Solo VPN: mejor eso que 127.0.0.1.
    expect(resolveReachableWsUrl({ host: "0.0.0.0", port: 7393, interfaces: { NordLynx: ifaces.NordLynx } }).wsUrl).toBe("ws://10.5.0.2:7393/ws");
  });

  test("buildPairingUri y renderTerminalQr generan un QR válido", async () => {
    const uri = buildPairingUri("ws://100.88.12.5:7317/ws", "abcdef1234567890");
    expect(uri).toBe("potion://pair?url=ws%3A%2F%2F100.88.12.5%3A7317%2Fws&token=abcdef1234567890");
    const qr = await renderTerminalQr(uri);
    expect(qr.length).toBeGreaterThan(20);
  });

  test("pairing.info y POST /pair devuelven el token del hub con un PIN válido", async () => {
    current = await startTestHub();
    const info = (await current.client.request("pairing.info", {})) as { wsUrl: string; pin: string; expiresAt: number };
    expect(info.wsUrl).toMatch(/^ws:\/\/.+:\d+\/ws$/);
    expect(info.pin).toMatch(/^\d{6}$/);

    const httpBase = current.hub.url.replace(/^ws:/, "http:").replace(/\/ws$/, "");
    const bad = await fetch(`${httpBase}/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: "999999" }),
    });
    expect(bad.status).toBe(401);

    const ok = await fetch(`${httpBase}/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: info.pin }),
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ token: "test-token" });

    // Petición sin cabecera Host (como HTTP/1.0 desde nc): no debe dar 500 Invalid URL
    const rawResp = await new Promise<string>((resolve, reject) => {
      let buf = "";
      Bun.connect({
        hostname: "127.0.0.1",
        port: current!.hub.server.port!,
        socket: {
          open(s) {
            s.write("GET /health HTTP/1.0\r\n\r\n");
          },
          data(_s, chunk) {
            buf += Buffer.from(chunk).toString("utf8");
          },
          close() {
            resolve(buf);
          },
          error(_s, err) {
            reject(err);
          },
        },
      });
    });
    expect(rawResp).toContain("200 OK");
    expect(rawResp.endsWith("ok")).toBe(true);
  });
});
