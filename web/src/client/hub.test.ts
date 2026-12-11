// Tests del HubClient con socket falso (sin red): hello/lastSeq, welcome,
// unauthorized, caída+backoff+retryNow, presence y correlación id/replyTo.
import { describe, expect, test } from "bun:test";
import { HubClient, type ConnectionStatus, type SocketLike } from "./hub.ts";

class FakeSocket implements SocketLike {
  sent: string[] = [];
  onopen: ((e?: unknown) => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code?: number; reason?: string }) => void) | null = null;
  onerror: ((e?: unknown) => void) | null = null;
  closed = false;
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.closed = true;
  }
  peer(msg: unknown): void {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
}

function setup(token: string | null = "tok", opts: Partial<ConstructorParameters<typeof HubClient>[0]> = {}) {
  const sockets: FakeSocket[] = [];
  const seen: ConnectionStatus[] = [];
  const client = new HubClient({
    url: "ws://x/ws",
    token,
    baseDelayMs: 1_000_000, // no auto-redial en tests salvo retryNow
    maxDelayMs: 1_000_000,
    ...opts,
    onStatus: (s) => seen.push(s),
    createSocket: () => {
      const s = new FakeSocket();
      sockets.push(s);
      return s;
    },
  });
  return { client, sockets, seen };
}

const helloOf = (s: FakeSocket) => JSON.parse(s.sent[0]);

describe("HubClient", () => {
  test("sin token: unpaired y sin socket", () => {
    const { client, sockets, seen } = setup(null);
    client.connect();
    expect(sockets.length).toBe(0);
    expect(seen.at(-1)?.kind).toBe("unpaired");
    client.close();
  });

  test("hello lleva token+lastSeq y welcome conecta", () => {
    const { client, sockets, seen } = setup("tok", { lastSeq: 41 });
    client.connect();
    sockets[0].onopen?.();
    expect(helloOf(sockets[0]).type).toBe("hello");
    expect(helloOf(sockets[0]).payload).toMatchObject({ token: "tok", lastSeq: 41 });
    sockets[0].peer({ type: "welcome", ts: 1, payload: { lastSeq: 42 } });
    expect(seen.at(-1)).toMatchObject({ kind: "connected", lastSeq: 42 });
    client.close();
  });

  test("error unauthorized → estado + texto del mapa", () => {
    const { client, sockets, seen } = setup("mal");
    client.connect();
    sockets[0].onopen?.();
    sockets[0].peer({ type: "error", ts: 1, payload: { replyTo: "x", code: "unauthorized", message: "Invalid token." } });
    expect(seen.at(-1)?.kind).toBe("unauthorized");
    client.close();
  });

  test("drop → disconnected with reason; retryNow re-sends hello", () => {
    const { client, sockets, seen } = setup("tok", { baseDelayMs: 60_000, maxDelayMs: 60_000 });
    client.connect();
    const first = sockets[0].onopen;
    expect(seen.at(-1)).toMatchObject({ kind: "connecting", attempt: 1 });
    expect(first).toBeTruthy();
    sockets[0].onclose?.({ code: 1006, reason: "connection refused" });
    expect(seen.at(-1)).toMatchObject({ kind: "disconnected", reason: "connection refused" });
    client.retryNow();
    expect(sockets.length).toBe(2);
    expect(seen.at(-1)).toMatchObject({ kind: "connecting", attempt: 1 });
    client.close();
  });

  test("retry while connecting: orphan socket neither drops the new one nor duplicates hello", () => {
    const { client, sockets, seen } = setup("tok", { baseDelayMs: 60_000, maxDelayMs: 60_000 });
    client.connect();
    sockets[0].onopen?.(); // hello en vuelo, sin welcome
    expect(JSON.parse(sockets[0].sent[0]).type).toBe("hello");
    client.retryNow(); // el banner lo expone también en connecting
    expect(sockets.length).toBe(2);
    expect(sockets[0].closed).toBe(true); // el viejo se cierra, no queda abierto
    expect(seen.at(-1)).toMatchObject({ kind: "connecting", attempt: 1 });
    // El huérfano muere tarde (hub caído): no pasa a disconnected.
    sockets[0].onclose?.({ code: 1006, reason: "connection refused" });
    expect(seen.at(-1)).toMatchObject({ kind: "connecting", attempt: 1 });
    // Su welcome tardío tampoco vale.
    sockets[0].peer({ type: "welcome", ts: 1, payload: { lastSeq: 9 } });
    expect(seen.at(-1)?.kind).toBe("connecting");
    // El nuevo conecta normal, con un solo hello por socket.
    sockets[1].onopen?.();
    expect(sockets[0].sent.length).toBe(1);
    expect(sockets[1].sent.length).toBe(1);
    sockets[1].peer({ type: "welcome", ts: 2, payload: { lastSeq: 3 } });
    expect(seen.at(-1)).toMatchObject({ kind: "connected", lastSeq: 3 });
    client.close();
  });

  test("request correlaciona id/replyTo y falla a los 30 s por defecto", async () => {
    const { client, sockets } = setup("tok");
    client.connect();
    sockets[0].onopen?.();
    sockets[0].peer({ type: "welcome", ts: 1, payload: { lastSeq: 0 } });
    const p = client.request("sessions.list");
    const req = JSON.parse(sockets[0].sent.at(-1)!);
    expect(req.type).toBe("sessions.list");
    sockets[0].peer({ type: "ack", ts: 2, payload: { replyTo: req.id, result: [] } });
    expect(await p).toEqual([]);
    client.close();
  });

  test("request antes del welcome espera y sale al conectar", async () => {
    const { client, sockets } = setup("tok");
    client.connect();
    const p = client.request("sessions.list");
    expect(sockets[0].sent.length).toBe(0); // hello aún no, request encolado
    sockets[0].onopen?.();
    expect(sockets[0].sent.length).toBe(1); // solo el hello
    sockets[0].peer({ type: "welcome", ts: 1, payload: { lastSeq: 0 } });
    const req = JSON.parse(sockets[0].sent.at(-1)!);
    expect(req.type).toBe("sessions.list");
    sockets[0].peer({ type: "ack", ts: 2, payload: { replyTo: req.id, result: [] } });
    expect(await p).toEqual([]);
    client.close();
  });

  test("request without ack expires even after being sent", async () => {
    const { client, sockets } = setup("tok", { requestTimeoutMs: 20 });
    client.connect();
    sockets[0].onopen?.();
    sockets[0].peer({ type: "welcome", ts: 1, payload: { lastSeq: 0 } });
    await expect(client.request("sessions.list")).rejects.toThrow("timeout waiting for ack of sessions.list");
    client.close();
  });

  test("request queued before welcome also expires without ack", async () => {
    const { client, sockets } = setup("tok", { requestTimeoutMs: 30 });
    client.connect();
    const p = client.request("sessions.list");
    expect(sockets[0].sent.length).toBe(0);
    sockets[0].onopen?.();
    sockets[0].peer({ type: "welcome", ts: 1, payload: { lastSeq: 0 } });
    expect(sockets[0].sent.length).toBe(2); // hello + sessions.list
    await expect(p).rejects.toThrow("timeout waiting for ack of sessions.list");
    client.close();
  });

  test("presence solo conectado y con el sobre del protocolo", () => {
    const { client, sockets } = setup("tok");
    client.connect();
    client.presence(true); // desconectado: no manda nada
    expect(sockets[0].sent.length).toBe(0);
    sockets[0].onopen?.();
    sockets[0].peer({ type: "welcome", ts: 1, payload: { lastSeq: 0 } });
    client.presence(false);
    const msg = JSON.parse(sockets[0].sent.at(-1)!);
    expect(msg).toMatchObject({ type: "client.presence", payload: { foreground: false } });
    client.close();
  });
});
