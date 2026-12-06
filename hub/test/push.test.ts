import { afterEach, describe, expect, test } from "bun:test";
import { ActionSigner } from "../src/push/action-signer.ts";
import { NtfyNotifier } from "../src/push/ntfy-notifier.ts";
import type { PushDetail } from "../src/push/push-dispatcher.ts";
import type { PushAction } from "../src/protocol/push.ts";
import { Presence } from "../src/api/presence.ts";
import { WebSocketNotifier } from "../src/push/websocket-notifier.ts";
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
      v: 1,
      kind: "permission",
      title: "Kai asks for permission",
      body: "Bash · ls",
      tag: "req-1",
      sessionId: "s-1",
      priority: 4,
      tags: ["lock"],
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
      expect(msg!.body.includes("rm -rf build")).toBe(detail === "full");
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
    expect(notifier.sent[0]!.body).toBe("sin emulador");
  });
});

describe("push: lo que espera tu respuesta", () => {
  test("un plan esperando avisa una vez, se retira al pedir cambios y vuelve a avisar con la v2", async () => {
    const { client, runtime, projectDir, notifier } = await startWithPush("full");
    await client.request("client.presence", { foreground: false });
    const s = (await client.request("session.start", { personaId: "kai", projectDir, text: "plan it" })) as { id: string };
    const agent = runtime.last;
    void agent.ask("ExitPlanMode", { plan: "# Add a README\n\n1. Intro." });
    const plan = (await client.waitFor("plan.changed")) as { id: string };
    expect(notifier.sent.map((m) => [m.title, m.tag])).toEqual([["Kai has a plan for you", `plan-${plan.id}`]]);
    expect(notifier.sent[0]!.body).toContain("Add a README");
    expect(notifier.sent[0]!.sessionId).toBe(s.id);
    expect(notifier.sent[0]!.kind).toBe("plan");

    await client.request("plan.comment", { planId: plan.id, version: 1, block: 1, quote: "1. Intro.", text: "more" });
    expect(notifier.sent).toHaveLength(1);
    await client.request("plan.requestChanges", { planId: plan.id });
    expect(notifier.retracted).toEqual([`plan-${plan.id}`]);

    void agent.ask("ExitPlanMode", { plan: "# Add a README\n\n1. Intro with purpose." }, "req-2");
    await Bun.sleep(20);
    expect(notifier.sent).toHaveLength(2);
  });

  test("las preguntas del agente avisan y se retiran al contestarlas desde la app", async () => {
    const { client, runtime, projectDir, notifier } = await startWithPush("minimal");
    await client.request("client.presence", { foreground: false });
    await client.request("session.start", { personaId: "kai", projectDir, text: "x" });
    void runtime.last.cb.askQuestions!(
      { source: "clarify", title: "Before I start", questions: [{ id: "q1", title: "Which DB?", options: [{ id: "pg", text: "Postgres" }, { id: "lite", text: "SQLite" }] }] } as never,
      new AbortController().signal,
    );
    const set = (await client.waitFor("questions.changed")) as { id: string };
    expect(notifier.sent.map((m) => m.title)).toEqual(["Kai has a question for you"]);
    expect(notifier.sent[0]!.body).not.toContain("Before I start");
    await client.request("questions.answer", { setId: set.id, answers: { q1: { options: ["pg"], note: "" } } });
    expect(notifier.retracted).toEqual([`questions-${set.id}`]);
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

describe("push: fin de turno (0052 §4)", () => {
  test("success avisa con tag turn:<sesión>; minimal no lleva el texto; full sí", async () => {
    for (const detail of ["minimal", "full"] as const) {
      const { client, projectDir, notifier, hub, runtime } = await startWithPush(detail);
      await client.request("client.presence", { foreground: false });
      const s = (await client.request("session.start", { personaId: "kai", projectDir, text: "hola" })) as { id: string };
      // El runtime termina el turno con éxito: el bridge emite session.turn_ended.
      runtime.last.reply("aquí está el resumen");
      await Bun.sleep(30);
      const [msg] = notifier.sent;
      expect(msg!.kind).toBe("turn");
      expect(msg!.title).toBe("Kai finished");
      expect(msg!.tag).toBe(`turn:${s.id}`);
      expect(msg!.sessionId).toBe(s.id);
      expect(msg!.body.includes("aquí está el resumen")).toBe(detail === "full");
      if (detail === "minimal") expect(msg!.body).toBe("Open Potion to read it.");
      client.close();
      await hub.close();
      current = null;
    }
  });

  test("un turno nuevo sustituye al anterior; con la app en primer plano no avisa", async () => {
    const { client, projectDir, notifier, runtime } = await startWithPush("minimal");
    await client.request("client.presence", { foreground: false });
    await client.request("session.start", { personaId: "kai", projectDir, text: "hola" });
    runtime.last.reply("uno");
    runtime.last.reply("dos");
    await Bun.sleep(30);
    expect(notifier.sent).toHaveLength(2);
    expect(notifier.sent[0]!.tag).toBe(notifier.sent[1]!.tag);

    await client.request("client.presence", { foreground: true });
    runtime.last.reply("tres");
    await Bun.sleep(30);
    expect(notifier.sent).toHaveLength(2);
  });

  test("un turno con error no avisa de fin (va por session.status)", async () => {
    const { client, projectDir, notifier, runtime } = await startWithPush("minimal");
    await client.request("client.presence", { foreground: false });
    await client.request("session.start", { personaId: "kai", projectDir, text: "hola" });
    runtime.last.cb.onEvent({ kind: "turn_end", outcome: "error", numTurns: 1, costUsd: 0, usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 } });
    await Bun.sleep(30);
    expect(notifier.sent).toEqual([]);
  });
});

describe("push: test y estado (0052 §9)", () => {
  test("push.test llega por WS al Android en primer plano; push.status no lleva secretos", async () => {
    const { client, notifier, hub } = await startWithPush("minimal");
    // Sin tocar la presencia: la app sigue en primer plano.
    const { HubClient } = await import("../src/client/hub-client.ts");
    const android = await HubClient.connect(hub.url);
    await android.request("hello", { token: "test-token", client: "android" });
    await android.request("client.presence", { foreground: true });
    await client.request("push.test", {});
    // El falso también lo recibe (ntfy en paralelo), pero lo que importa es el WS en primer plano.
    expect(notifier.sent).toHaveLength(1);
    expect(notifier.sent[0]!.kind).toBe("notice");
    const notify = (await android.waitFor("push.notify")) as { payload: { kind: string; title: string } };
    expect(notify.payload.kind).toBe("notice");
    expect(notify.payload.title).toBe("Potion");
    android.close();

    const status = (await client.request("push.status", {})) as { transport: string; detail: string; connected: unknown };
    expect(status.detail).toBe("minimal");
    expect(status.connected).toBe(true);
    expect(String(JSON.stringify(status))).not.toContain("test-token");
    expect(String(JSON.stringify(status))).not.toContain("s3cret");
  });

  test("push.status refleja el detalle full", async () => {
    const { client } = await startWithPush("full");
    const status = (await client.request("push.status", {})) as { detail: string };
    expect(status.detail).toBe("full");
  });

});

describe("push: solo Android en segundo plano por WebSocket (0052 §1)", () => {
  test("push.notify solo llega a Android en segundo plano; push.cancel a todos los Android", async () => {
    const presence = new Presence();
    const got: Record<string, string[]> = { androidBg: [], androidFg: [], desktopBg: [], unknown: [] };
    const conn = (key: keyof typeof got, foreground: boolean, client?: "android" | "desktop") => {
      const c = { send: (m: string) => void got[key].push(m) };
      presence.set(c, foreground, client);
      return c;
    };
    conn("androidBg", false, "android");
    conn("androidFg", true, "android");
    conn("desktopBg", false, "desktop");
    conn("unknown", false, undefined);
    const notified: { payload: unknown; to: object[] }[] = [];
    const cancelled: { tag: string; to: object[] }[] = [];
    const ws = new WebSocketNotifier(presence, {
      pushNotify: (payload, to) => void notified.push({ payload, to }),
      pushCancel: (tag, to) => void cancelled.push({ tag, to }),
    });

    await ws.send({ v: 1, kind: "permission", title: "Kai asks for permission", body: "x", tag: "r1", priority: 4, actions: [], tags: [] });
    expect(notified).toHaveLength(1);
    expect(got.androidBg).toHaveLength(0);
    const [n] = notified;
    expect(n!.to).toHaveLength(1);
    // Solo el Android en segundo plano; ni el Android en primer plano, ni el escritorio, ni el desconocido.
    expect(n!.to[0]).toBe([...presence.androidBackground()][0]);

    await ws.retract("r1");
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0]!.tag).toBe("r1");
    expect(cancelled[0]!.to).toHaveLength(2);
  });

  test("de punta a punta: el permiso llega por WS al Android en segundo plano, no al escritorio", async () => {
    const { client, runtime, projectDir, hub } = await startWithPush("minimal");
    await client.request("client.presence", { foreground: false });
    const { HubClient } = await import("../src/client/hub-client.ts");
    const android = await HubClient.connect(hub.url);
    await android.request("hello", { token: "test-token", client: "android" });
    await android.request("client.presence", { foreground: false });
    const desktop = await HubClient.connect(hub.url);
    await desktop.request("hello", { token: "test-token", client: "desktop" });
    await desktop.request("client.presence", { foreground: false });

    let desktopGot = false;
    desktop.onAny((m) => {
      if ((m as { type: string }).type === "push.notify") desktopGot = true;
    });
    await client.request("session.start", { personaId: "kai", projectDir, text: "x" });
    void runtime.last.ask("Bash", { command: "ls" });
    const notify = (await android.waitFor("push.notify")) as { payload: { kind: string; tag: string; sessionId: string } };
    expect(notify.payload.kind).toBe("permission");
    expect(notify.payload.sessionId).toBeTruthy();

    await Bun.sleep(50);
    expect(desktopGot).toBe(false);

    const req = await client.waitFor("permission.requested");
    await client.request("permission.respond", { requestId: (req as { requestId: string }).requestId, decision: "deny" });
    const cancel = (await android.waitFor("push.cancel")) as { tag: string };
    expect(cancel.tag).toBe((req as { requestId: string }).requestId);

    android.close();
    desktop.close();
  });
});

describe("push: compatibilidad con ntfy (0005)", () => {
  test("el sobre nuevo se publica con click desde sessionId y sequence_id desde tag", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    const { NtfyNotifier: N } = await import("../src/push/ntfy-notifier.ts");
    const n = new N({ serverUrl: "https://ntfy.example.com/", topic: "potion-abc123def456", fetch: fakeFetch });
    await n.send({ v: 1, kind: "turn", title: "Kai finished", body: "Open Potion to read it.", tag: "turn:s-1", sessionId: "s-1", priority: 3, actions: [], tags: [] });
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body).toMatchObject({ message: "Open Potion to read it.", sequence_id: "turn:s-1", click: "potion://session/s-1" });
  });
});
