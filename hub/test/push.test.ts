import { afterEach, describe, expect, test } from "bun:test";
import { ActionSigner } from "../src/push/action-signer.ts";
import { NtfyNotifier } from "../src/push/ntfy-notifier.ts";
import type { PushDetail } from "../src/push/push-dispatcher.ts";
import type { PushAction } from "../src/push/push-notifier.ts";
import { FakeNotifier } from "./fakes/fake-notifier.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

describe("ActionSigner", () => {
  test("la firma vale solo para esa petición y esa decisión", () => {
    const s = new ActionSigner("secreto");
    const sig = s.sign({ requestId: "r1", decision: "allow" });
    expect(s.verify({ requestId: "r1", decision: "allow" }, sig)).toBe(true);
    expect(s.verify({ requestId: "r1", decision: "deny" }, sig)).toBe(false);
    expect(s.verify({ requestId: "r2", decision: "allow" }, sig)).toBe(false);
    expect(new ActionSigner("otro").verify({ requestId: "r1", decision: "allow" }, sig)).toBe(false);
  });
});

describe("NtfyNotifier", () => {
  test("publica JSON en la raíz con token y acciones http; retira con DELETE /topic/seq", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    const n = new NtfyNotifier({ serverUrl: "https://ntfy.example.com/", topic: "potion-abc123def456", accessToken: "tk_x", fetch: fakeFetch });
    await n.send({
      title: "Kai asks for permission",
      message: "Bash · ls",
      priority: 4,
      tags: ["lock"],
      sequenceId: "req-1",
      actions: [{ kind: "http", label: "Allow", url: "http://100.1.2.3:7317/push/permission", body: '{"a":1}', clear: true }],
    });
    await n.retract("req-1");

    expect(calls[0]!.url).toBe("https://ntfy.example.com/");
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer tk_x");
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body).toMatchObject({ topic: "potion-abc123def456", title: "Kai asks for permission", priority: 4, sequence_id: "req-1" });
    expect(body.actions[0]).toEqual({
      action: "http",
      label: "Allow",
      url: "http://100.1.2.3:7317/push/permission",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"a":1}',
      clear: true,
    });
    expect(calls[1]).toMatchObject({ url: "https://ntfy.example.com/potion-abc123def456/req-1", init: { method: "DELETE" } });
  });

  test("un error de ntfy se propaga con el código", async () => {
    const fakeFetch = (async () => new Response("forbidden", { status: 403 })) as unknown as typeof fetch;
    const n = new NtfyNotifier({ serverUrl: "https://ntfy.sh", topic: "t".repeat(16), fetch: fakeFetch });
    expect(await rejectionOf(n.retract("x"))).toMatchObject({ message: expect.stringContaining("403") });
  });
});

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

async function startWithPush(detail: PushDetail = "minimal") {
  const notifier = new FakeNotifier();
  current = await startTestHub({ push: { notifier, secret: "s3cret", hubUrl: "http://phone-reachable:7317", detail } });
  return { ...current, notifier };
}

/** Pulsa un botón de la notificación como lo haría el teléfono, pero contra el hub del test. */
function press(hub: TestHub["hub"], action: PushAction) {
  if (action.kind !== "http") throw new Error("no es un botón http");
  return fetch(`http://${hub.server.hostname}:${hub.server.port}${new URL(action.url).pathname}`, { method: "POST", body: action.body });
}

describe("push: qué se notifica", () => {
  test("con la app en primer plano no se manda nada", async () => {
    const { client, runtime, projectDir, notifier } = await startWithPush();
    await client.request("session.start", { personaId: "kai", projectDir, text: "x" });
    void runtime.last.ask("Bash", { command: "rm -rf build" });
    await client.waitFor("permission.requested");
    expect(notifier.sent).toEqual([]);
  });

  test("minimal: sin el comando y sin botón Aprobar; full: con detalle y Aprobar + Denegar", async () => {
    for (const detail of ["minimal", "full"] as const) {
      const { client, runtime, projectDir, notifier, hub } = await startWithPush(detail);
      await client.request("client.presence", { foreground: false });
      await client.request("session.start", { personaId: "kai", projectDir, text: "x" });
      void runtime.last.ask("Bash", { command: "rm -rf build" });
      await client.waitFor("permission.requested");
      const [msg] = notifier.sent;
      expect(msg!.title).toBe("Kai asks for permission");
      expect(msg!.message.includes("rm -rf build")).toBe(detail === "full");
      expect(msg!.actions.map((a) => a.label)).toEqual(detail === "full" ? ["Allow", "Deny"] : ["Deny"]);
      expect(JSON.stringify(msg)).not.toContain("test-token");
      client.close();
      await hub.close();
      current = null;
    }
  });

  test("defaultToNo: nunca hay botón Aprobar, ni en modo full", async () => {
    const { client, runtime, projectDir, notifier } = await startWithPush("full");
    await client.request("client.presence", { foreground: false });
    await client.request("session.start", { personaId: "kai", projectDir, text: "x" });
    void runtime.last.cb.askPermission(
      { requestId: "r-danger", toolName: "Bash", input: { command: "git reset --hard" }, defaultToNo: true, canRemember: false },
      new AbortController().signal,
    );
    await client.waitFor("permission.requested");
    expect(notifier.sent[0]!.actions.map((a) => a.label)).toEqual(["Deny"]);
    expect(notifier.sent[0]!.priority).toBe(5);
  });

  test("un veredicto nuevo avisa una vez; otros cambios de la tarjeta no repiten el aviso", async () => {
    const { client, projectDir, notifier } = await startWithPush("full");
    await client.request("client.presence", { foreground: false });
    const card = (await client.request("card.create", { projectDir, title: "Login" })) as { id: string };
    await client.request("verdict.submit", { cardId: card.id, verdict: "BLOCKED", reason: "sin emulador" });
    await client.request("card.comment", { cardId: card.id, text: "lo miro luego" });
    expect(notifier.sent.map((m) => m.title)).toEqual(["BLOCKED · Login"]);
    expect(notifier.sent[0]!.message).toBe("sin emulador");
  });
});

describe("push: botones de la notificación", () => {
  test("Aprobar desde la notificación desbloquea al agente; pulsar otra vez da 409", async () => {
    const { client, runtime, projectDir, notifier, hub } = await startWithPush("full");
    await client.request("client.presence", { foreground: false });
    await client.request("session.start", { personaId: "kai", projectDir, text: "x" });
    const answer = runtime.last.ask("Bash", { command: "./gradlew test" });
    await client.waitFor("permission.requested");
    const approve = notifier.sent[0]!.actions.find((a) => a.label === "Allow")!;

    expect((await press(hub, approve)).status).toBe(200);
    expect((await answer).behavior).toBe("allow");
    expect((await press(hub, approve)).status).toBe(409);
  });

  test("una firma alterada da 403 y no resuelve nada", async () => {
    const { client, runtime, projectDir, notifier, hub } = await startWithPush("full");
    await client.request("client.presence", { foreground: false });
    await client.request("session.start", { personaId: "kai", projectDir, text: "x" });
    void runtime.last.ask("Bash", { command: "ls" });
    await client.waitFor("permission.requested");
    const deny = notifier.sent[0]!.actions.find((a) => a.label === "Deny")! as Extract<PushAction, { kind: "http" }>;
    const forged = { ...deny, body: deny.body.replace('"deny"', '"allow"') };
    expect((await press(hub, forged)).status).toBe(403);
    expect((await client.request("permissions.list")) as unknown[]).toHaveLength(1);
  });

  test("si se responde desde la app, la notificación se retira", async () => {
    const { client, runtime, projectDir, notifier } = await startWithPush();
    await client.request("client.presence", { foreground: false });
    await client.request("session.start", { personaId: "kai", projectDir, text: "x" });
    void runtime.last.ask("Bash", { command: "ls" });
    const req = await client.waitFor("permission.requested");
    await client.request("permission.respond", { requestId: req.requestId, decision: "deny" });
    expect(notifier.retracted).toEqual([req.requestId]);
  });
});
