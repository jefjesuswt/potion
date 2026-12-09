import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { Database } from "bun:sqlite";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConfigError, loadConfig } from "../src/config/config.ts";
import { HubClient } from "../src/client/hub-client.ts";
import { PersonaError, PersonaRepository } from "../src/personas/persona-repository.ts";
import type { Card, SessionEvent } from "../src/protocol/index.ts";
import { FakeNotifier } from "./fakes/fake-notifier.ts";
import { FakeRuntime } from "./fakes/fake-runtime.ts";
import { startTestHub, TOKEN, tempHome, freePort } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
const open: TestHub[] = [];
const start = async (opts?: Parameters<typeof startTestHub>[0]) => {
  const t = await startTestHub(opts);
  open.push(t);
  return t;
};
afterEach(async () => {
  for (const t of open.splice(0)) {
    t.client.close();
    await t.hub.close();
  }
});

type Summary = { id: string; state: string };
const startSession = (t: TestHub, text?: string, personaId = "kai") =>
  t.client.request("session.start", { personaId, projectDir: t.projectDir, text }) as Promise<Summary>;
const stateOf = async (t: TestHub, id: string) =>
  ((await t.client.request("sessions.list")) as Summary[]).find((s) => s.id === id)?.state;
const historyKinds = async (t: TestHub, id: string) =>
  ((await t.client.request("session.history", { sessionId: id })) as { event: SessionEvent }[]).map((h) => h.event.kind);
const waitState = (t: TestHub, id: string, state: string) => t.client.waitFor("session.status", (p) => p.sessionId === id && p.state === state);

/** Añade una persona válida con otro id, copiando la de ejemplo. */
function addPersona(personasDir: string, id: string) {
  cpSync(join(personasDir, "kai"), join(personasDir, id), { recursive: true });
  writeFileSync(join(personasDir, id, "persona.yaml"), `id: ${id}\nname: ${id}\nrole: worker\nmodel: sonnet\n`);
}

function writePersonaYaml(personasDir: string, folder: string, yaml: string) {
  mkdirSync(join(personasDir, folder), { recursive: true });
  writeFileSync(join(personasDir, folder, "persona.yaml"), yaml);
}

describe("sad paths: personas", () => {
  const BROKEN = {
    "yaml-roto": "id: [sin cerrar\n  - x: : :",
    "esquema-malo": "id: esquema-malo\nname: Solo nombre\n",
    "carpeta-distinta": "id: otro-id\nname: X\nrole: r\nmodel: sonnet\n",
  };

  test("una persona malformada no rompe personas.list: se omite y se informa", () => {
    const { personasDir } = tempHome();
    for (const [folder, yaml] of Object.entries(BROKEN)) writePersonaYaml(personasDir, folder, yaml);
    const skipped: PersonaError[] = [];
    const list = new PersonaRepository(personasDir, (e) => skipped.push(e)).list();
    expect(list.map((p) => p.id)).toEqual(["kai", "rex"]);
    expect(skipped.map((e) => e.code)).toEqual(["invalid_persona", "invalid_persona", "invalid_persona"]);
    const messages = skipped.map((e) => e.message).join("\n");
    expect(messages).toMatch(/"yaml-roto" is not valid YAML/);
    expect(messages).toMatch(/"esquema-malo" is invalid: role: .*model: /);
    expect(messages).toMatch(/"carpeta-distinta" declares id "otro-id"/);
  });

  test("por la API: personas.list sigue devolviendo las buenas y session.start con la mala da invalid_persona", async () => {
    const t = await start();
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    for (const [folder, yaml] of Object.entries(BROKEN)) writePersonaYaml(t.personasDir, folder, yaml);
    const list = (await t.client.request("personas.list")) as { id: string }[];
    expect(list.map((p) => p.id)).toEqual(["kai", "rex"]);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
    for (const folder of Object.keys(BROKEN)) {
      expect(await rejectionOf(startSession(t, undefined, folder))).toMatchObject({ code: "invalid_persona" });
    }
    expect(await t.client.request("sessions.list")).toEqual([]);
  });
});

describe("sad paths: cola", () => {
  async function queuedWithDeletedPersona() {
    const t = await start({ maxConcurrentSessions: 1 });
    addPersona(t.personasDir, "efimera");
    const first = await startSession(t, "a");
    const doomed = await startSession(t, "b", "efimera");
    const healthy = await startSession(t, "c");
    expect([doomed.state, healthy.state]).toEqual(["queued", "queued"]);
    rmSync(join(t.personasDir, "efimera"), { recursive: true });
    return { t, first, doomed, healthy };
  }

  test("stop() de la sesión viva: la encolada sin persona acaba en error con evento y la cola sigue", async () => {
    const { t, first, doomed, healthy } = await queuedWithDeletedPersona();
    await t.client.request("session.stop", { sessionId: first.id });
    expect(await stateOf(t, doomed.id)).toBe("error");
    expect(await historyKinds(t, doomed.id)).toEqual(["user_message", "runtime_error"]);
    expect(await stateOf(t, healthy.id)).toBe("running");
    expect(t.runtime.sessions).toHaveLength(2); // la primera y la sana; la condenada nunca arrancó
  });

  test("onExit del runtime: igual, sin lanzar dentro del callback", async () => {
    const { t, doomed, healthy } = await queuedWithDeletedPersona();
    expect(() => t.runtime.last.cb.onExit(undefined)).not.toThrow();
    expect(await stateOf(t, doomed.id)).toBe("error");
    expect(await stateOf(t, healthy.id)).toBe("running");
  });

  test("si el runtime lanza al arrancar una encolada, también acaba en error y la cola sigue", async () => {
    const t = await start({ maxConcurrentSessions: 1 });
    const first = await startSession(t, "a");
    const doomed = await startSession(t, "b");
    const healthy = await startSession(t, "c");
    const realStart = t.runtime.start.bind(t.runtime);
    let calls = 0;
    t.runtime.start = (spec, cb) => {
      if (++calls === 1) throw new Error("no hay binario");
      return realStart(spec, cb);
    };
    await t.client.request("session.stop", { sessionId: first.id });
    expect(await stateOf(t, doomed.id)).toBe("error");
    expect(await stateOf(t, healthy.id)).toBe("running");
  });
});

describe("sad paths: caída del runtime", () => {
  test("onExit('boom'): error, runtime_error en el historial, permisos caducados y la cola avanza", async () => {
    const t = await start({ maxConcurrentSessions: 1 });
    const s = await startSession(t, "hola");
    const queued = await startSession(t, "después");
    const crashing = t.runtime.last;
    const answer = crashing.ask("Bash", { command: "ls" });
    await t.client.waitFor("permission.requested");

    crashing.cb.onExit("boom");

    expect(await stateOf(t, s.id)).toBe("error");
    expect(await historyKinds(t, s.id)).toContain("runtime_error");
    expect((await answer).behavior).toBe("deny");
    await t.client.waitFor("permission.resolved", (p) => p.decision === "expired");
    expect(await t.client.request("permissions.list")).toEqual([]);
    expect(await stateOf(t, queued.id)).toBe("running");
    expect(t.runtime.sessions).toHaveLength(2);
  });

  test("enviar a una sesión en error la reanuda con su id de runtime (comportamiento decidido)", async () => {
    const t = await start();
    const s = await startSession(t, "hola");
    t.runtime.last.cb.onExit("boom");
    expect(await stateOf(t, s.id)).toBe("error");
    await t.client.request("session.send", { sessionId: s.id, text: "¿sigues?" });
    expect(t.runtime.last.spec.resumeId).toBe("runtime-1");
    expect(await stateOf(t, s.id)).toBe("running");
  });
});

describe("sad paths: reinicio del hub", () => {
  test("tras cierre limpio: sesión stopped, permiso expired y send reanuda con el id guardado", async () => {
    const reuse = { dbPath: join(mkdtempSync(join(tmpdir(), "potion-db-")), "hub.sqlite"), dirs: tempHome() };
    const first = await startTestHub({ reuse });
    const s = await startSession(first, "hola");
    void first.runtime.last.ask("Bash", { command: "ls" });
    await first.client.waitFor("permission.requested");
    first.client.close();
    await first.hub.close(); // suelta el candado; el segundo hub puede abrir la base

    const second = await start({ reuse });
    expect(await stateOf(second, s.id)).toBe("stopped");
    expect(await second.client.request("permissions.list")).toEqual([]);
    const db = new Database(reuse.dbPath, { readonly: true });
    expect(db.query("SELECT status FROM permissions").all()).toEqual([{ status: "expired" }]);
    db.close();

    await second.client.request("session.send", { sessionId: s.id, text: "¿sigues ahí?" });
    expect(second.runtime.last.spec.resumeId).toBe("runtime-1");
    expect(await stateOf(second, s.id)).toBe("running");
  });

  test("tras una caída: lock huérfano, running/pending se recuperan y send reanuda", async () => {
    const reuse = { dbPath: join(mkdtempSync(join(tmpdir(), "potion-db-")), "hub.sqlite"), dirs: tempHome() };
    const port = await freePort();
    // Primer hub con sesión running y permiso pendiente, sin cerrar (como un kill -9).
    const first = await startTestHub({ reuse, port });
    const s = await startSession(first, "hola");
    void first.runtime.last.ask("Bash", { command: "ls" });
    await first.client.waitFor("permission.requested");
    first.client.close();
    await first.hub.server.stop(true); // cae sin close(): no suelta el candado ni cierra la base
    // El proceso murió: el .lock queda huérfano con un pid que ya no existe.
    const dead = Bun.spawn([process.execPath, "-e", "0"], { stdout: "ignore", stderr: "ignore" });
    const deadPid = dead.pid;
    await dead.exited;
    writeFileSync(`${reuse.dbPath}.lock`, JSON.stringify({ v: 2, pid: deadPid, start: "0" }));

    const second = await start({ reuse, port });
    expect(await stateOf(second, s.id)).toBe("stopped");
    expect(await second.client.request("permissions.list")).toEqual([]);
    const db = new Database(reuse.dbPath, { readonly: true });
    expect(db.query("SELECT status FROM permissions").all()).toEqual([{ status: "expired" }]);
    db.close();

    await second.client.request("session.send", { sessionId: s.id, text: "¿sigues ahí?" });
    expect(second.runtime.last.spec.resumeId).toBe("runtime-1");
    expect(await stateOf(second, s.id)).toBe("running");
  });

  test("un lock huérfano de un proceso muerto no impide arrancar", async () => {
    const reuse = { dbPath: join(mkdtempSync(join(tmpdir(), "potion-db-")), "hub.sqlite"), dirs: tempHome() };
    const port = await freePort();
    // Un hub anterior murió sin release(): queda el .lock con su pid, que ya no existe.
    const proc = Bun.spawn([process.execPath, "-e", "0"], { stdout: "ignore", stderr: "ignore" });
    const dead = proc.pid;
    await proc.exited;
    writeFileSync(`${reuse.dbPath}.lock`, JSON.stringify({ v: 2, pid: dead, start: "0" }));

    const t = await start({ reuse, port });
    expect(await t.client.request("sessions.list")).toEqual([]);
  });

  test("un segundo hub sobre la misma base no arranca ni marca huérfanas al primero", async () => {
    const reuse = { dbPath: join(mkdtempSync(join(tmpdir(), "potion-db-")), "hub.sqlite"), dirs: tempHome() };
    const port = await freePort();
    const first = await start({ reuse, port });
    const s = await startSession(first, "trabaja");
    expect(await stateOf(first, s.id)).toBe("running");

    // Contra main el segundo hub corre el mantenimiento y deja la sesión en `stopped`; aquí ni la toca.
    await expect(start({ reuse, port })).rejects.toThrow();
    expect(await stateOf(first, s.id)).toBe("running");
  });
});

/** Socket sin HubClient para mandar basura al hub y mirar cómo cierra. */
function rawSocket(url: string) {
  const ws = new WebSocket(url);
  const received: { type: string; payload: Record<string, unknown> }[] = [];
  ws.addEventListener("message", (ev) => received.push(JSON.parse(String(ev.data))));
  const opened = new Promise<void>((resolve) => ws.addEventListener("open", () => resolve(), { once: true }));
  const closed = new Promise<{ code: number }>((resolve) => ws.addEventListener("close", (ev) => resolve({ code: ev.code }), { once: true }));
  const nextMessage = async () => {
    const before = received.length;
    for (let i = 0; i < 100 && received.length === before; i++) await Bun.sleep(10);
    return received.at(-1)!;
  };
  return { ws, received, opened, closed, nextMessage };
}

describe("sad paths: protocolo WebSocket", () => {
  test("JSON malformado, sobre sin id o sin type: error con código y la conexión sigue viva", async () => {
    const t = await start();
    const raw = rawSocket(t.hub.url);
    await raw.opened;
    raw.ws.send("{esto no es json");
    expect(await raw.nextMessage()).toMatchObject({ type: "error", payload: { code: "bad_json" } });
    raw.ws.send(JSON.stringify({ type: "personas.list" }));
    expect(await raw.nextMessage()).toMatchObject({ type: "error", payload: { code: "bad_envelope" } });
    raw.ws.send(JSON.stringify({ id: "1", payload: {} }));
    expect(await raw.nextMessage()).toMatchObject({ type: "error", payload: { code: "bad_envelope" } });
    raw.ws.send(JSON.stringify({ type: "hello", id: "2", payload: { token: TOKEN } }));
    expect(await raw.nextMessage()).toMatchObject({ type: "ack", payload: { replyTo: "2" } });
    expect(raw.received.map((m) => m.type)).toContain("welcome");
    raw.ws.close();
  });

  test("tipo desconocido tras hello: unknown_type; antes del hello cualquier cosa es unauthorized y no ejecuta nada", async () => {
    const t = await start({ authenticate: false });
    expect(await rejectionOf(t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir }))).toMatchObject({ code: "unauthorized" });
    expect(await rejectionOf(t.client.request("nada.raro" as never))).toMatchObject({ code: "unauthorized" });
    expect(t.runtime.sessions).toHaveLength(0);
    await t.client.request("hello", { token: TOKEN });
    expect(await rejectionOf(t.client.request("nada.raro" as never))).toMatchObject({ code: "unknown_type" });
  });

  test("sin hello a tiempo el hub cierra con 4001", async () => {
    const t = await start({ helloTimeoutMs: 100 });
    const raw = rawSocket(t.hub.url);
    expect(await raw.closed).toEqual({ code: 4001 });
  });

  test("un segundo hello en la misma conexión se rechaza y no repite welcome ni replay", async () => {
    const t = await start();
    await startSession(t, "hola");
    expect(await rejectionOf(t.client.request("hello", { token: TOKEN, lastSeq: 0 }))).toMatchObject({ code: "already_authenticated" });
    expect(t.client.received.filter((m) => m.type === "welcome")).toHaveLength(1);
    expect(t.client.received.filter((m) => m.type === "session.event")).toHaveLength(1);
    expect(await t.client.request("personas.list")).toBeArray(); // sigue autenticada
  });

  test("si la app se desconecta con un permiso pendiente, sigue pendiente y se reenvía en la siguiente conexión", async () => {
    const t = await start();
    await startSession(t, "hola");
    const answer = t.runtime.last.ask("Bash", { command: "ls" });
    const req = await t.client.waitFor("permission.requested");
    t.client.close();
    await Bun.sleep(50);

    const again = await HubClient.connect(t.hub.url);
    await again.request("hello", { token: TOKEN });
    expect((await again.waitFor("permission.requested")).requestId).toBe(req.requestId);
    await again.request("permission.respond", { requestId: req.requestId, decision: "allow" });
    expect((await answer).behavior).toBe("allow");
    again.close();
  });
});

describe("sad paths: sesiones", () => {
  test("interrupt en una sesión idle no se cuelga y la deja idle", async () => {
    const t = await start({ interruptTurnEndTimeoutMs: 100 });
    const s = await startSession(t);
    await t.client.request("session.interrupt", { sessionId: s.id });
    await Bun.sleep(40); // el FakeRuntime cierra el turno 20 ms después
    expect(await stateOf(t, s.id)).toBe("idle");
  });

  test("si el runtime nunca emite turn_end, interrupt vence el plazo, sigue y envía el texto", async () => {
    const t = await start({ runtime: new FakeRuntime({ interruptClosesTurn: false }), interruptTurnEndTimeoutMs: 150 });
    const s = await startSession(t, "tarea larga");
    const began = Date.now();
    await t.client.request("session.interrupt", { sessionId: s.id, text: "otra cosa" });
    expect(Date.now() - began).toBeGreaterThanOrEqual(140);
    expect(Date.now() - began).toBeLessThan(2_000);
    expect(t.runtime.last.sent.at(-1)).toEqual({ text: "otra cosa", mode: "steer" });
  });

  test("stop dos veces: ambas responden bien y el runtime se detiene una sola vez", async () => {
    const t = await start();
    const s = await startSession(t);
    let stops = 0;
    const realStop = t.runtime.last;
    Object.defineProperty(realStop, "stopped", { set: () => void stops++, get: () => stops > 0 });
    await t.client.request("session.stop", { sessionId: s.id });
    await t.client.request("session.stop", { sessionId: s.id });
    expect(stops).toBe(1);
    expect(await stateOf(t, s.id)).toBe("stopped");
  });

  test("códigos de error al operar con sesiones inexistentes, no activas o en cola", async () => {
    const t = await start({ maxConcurrentSessions: 1 });
    expect(await rejectionOf(t.client.request("session.send", { sessionId: "nada", text: "x" }))).toMatchObject({ code: "not_found" });
    expect(await rejectionOf(t.client.request("session.stop", { sessionId: "nada" }))).toMatchObject({ code: "not_found" });
    // try/catch en vez de .rejects: con este rechazo síncrono dentro de una función async, Bun lo marca como no gestionado.
    const interruptCode = await t.client.request("session.interrupt", { sessionId: "nada" }).catch((e: { code: string }) => e.code);
    expect(interruptCode).toBe("not_found"); // igual que send y stop: la sesión no existe
    await startSession(t, "trabaja");
    const queued = await startSession(t);
    expect(await rejectionOf(t.client.request("session.send", { sessionId: queued.id, text: "x" }))).toMatchObject({ code: "not_live" });
  });

  test("send a una sesión detenida sin capacidad: capacity, y la sesión sigue stopped", async () => {
    const t = await start({ maxConcurrentSessions: 1 });
    const a = await startSession(t);
    await t.client.request("session.stop", { sessionId: a.id });
    await startSession(t, "trabaja"); // ocupa el único hueco (con turno en curso: idle se pausaría)
    expect(await rejectionOf(t.client.request("session.send", { sessionId: a.id, text: "hola" }))).toMatchObject({ code: "capacity" });
    expect(await stateOf(t, a.id)).toBe("stopped");
  });

  test("projectDir que es un archivo o no existe: invalid, y no se crea ninguna sesión", async () => {
    const t = await start();
    const file = join(t.projectDir, "archivo.txt");
    writeFileSync(file, "x");
    for (const projectDir of [file, join(t.projectDir, "no-existe")]) {
      expect(await rejectionOf(t.client.request("session.start", { personaId: "kai", projectDir }))).toMatchObject({ code: "invalid" });
    }
    expect(await t.client.request("sessions.list")).toEqual([]);
  });
});

describe("sad paths: tablero", () => {
  const newCard = async (t: TestHub) => (await t.client.request("card.create", { projectDir: t.projectDir, title: "Tarea" })) as Card;
  const attach = (t: TestHub, cardId: string, path: string) => t.client.request("evidence.attach", { cardId, path, kind: "log" });

  test("assign con personas que no existen: not_found y la tarjeta no cambia; con personas reales, ok", async () => {
    const t = await start();
    const card = await newCard(t);
    expect(await rejectionOf(t.client.request("card.assign", { cardId: card.id, assignees: ["kai", "fantasma"] }))).toMatchObject({ code: "not_found" });
    expect(((await t.client.request("board.get", { projectDir: t.projectDir })) as Card[])[0]!.assignees).toEqual([]);
    const ok = (await t.client.request("card.assign", { cardId: card.id, assignees: ["kai"] })) as Card;
    expect(ok.assignees).toEqual(["kai"]);
  });

  test("evidencia fuera del proyecto y de POTION_HOME: rechazada, incluida la ruta con '..' y el enlace simbólico", async () => {
    const t = await start();
    const card = await newCard(t);
    const outside = mkdtempSync(join(tmpdir(), "potion-fuera-"));
    writeFileSync(join(outside, "secreto.txt"), "x");
    const attempts = [join(outside, "secreto.txt"), "../../../../etc/passwd", join(t.projectDir, "..", "..", "etc", "passwd"), "/etc/passwd", "/etc/no-existe-potion"];
    // En Windows crear enlaces simbólicos pide modo desarrollador o administrador: sin permiso, ese caso se salta.
    if (trySymlink(join(outside, "secreto.txt"), join(t.projectDir, "enlace.txt"))) attempts.push("enlace.txt");
    for (const path of attempts) {
      expect(await rejectionOf(attach(t, card.id, path))).toMatchObject({ code: "invalid_path" });
    }
  });

  test("evidencia dentro del proyecto (aunque pase por '..') o dentro de la carpeta de Potion: aceptada", async () => {
    const t = await start();
    const card = await newCard(t);
    mkdirSync(join(t.projectDir, "sub"));
    writeFileSync(join(t.projectDir, "ok.png"), "x");
    writeFileSync(join(t.home, "traza.log"), "x");
    await attach(t, card.id, "sub/../ok.png");
    const withHome = (await attach(t, card.id, join(t.home, "traza.log"))) as Card;
    expect(withHome.evidence).toHaveLength(2);
  });

  test("mover una tarjeta inexistente: not_found", async () => {
    const t = await start();
    expect(await rejectionOf(t.client.request("card.move", { cardId: "nada", to: "ready" }))).toMatchObject({ code: "not_found" });
  });

  test("título vacío o solo espacios: rechazado al crear y al actualizar; la tarjeta conserva su título", async () => {
    const t = await start();
    expect(await rejectionOf(t.client.request("card.create", { projectDir: t.projectDir, title: "" }))).toMatchObject({ code: "invalid_payload" });
    expect(await rejectionOf(t.client.request("card.create", { projectDir: t.projectDir, title: "   " }))).toMatchObject({ code: "invalid" });
    const card = await newCard(t);
    expect(await rejectionOf(t.client.request("card.update", { cardId: card.id, title: "" }))).toMatchObject({ code: "invalid_payload" });
    expect(await rejectionOf(t.client.request("card.update", { cardId: card.id, title: "   " }))).toMatchObject({ code: "invalid" });
    expect(((await t.client.request("board.get", { projectDir: t.projectDir })) as Card[])[0]!.title).toBe("Tarea");
  });
});

describe("sad paths: push", () => {
  class RejectingNotifier extends FakeNotifier {
    override async send(): Promise<void> {
      throw new Error("ntfy caído");
    }
    override async retract(): Promise<void> {
      throw new Error("ntfy caído");
    }
  }

  const withPush = (notifier = new FakeNotifier()) =>
    start({ push: { notifier, secret: "s3cret", hubUrl: "http://phone:7317", detail: "minimal" } });
  const httpUrl = (t: TestHub, path = "/push/permission") => `http://${t.hub.server.hostname}:${t.hub.server.port}${path}`;

  test("si ntfy rechaza send y retract, el hub sigue vivo y el flujo de permisos funciona", async () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    const t = await withPush(new RejectingNotifier());
    await t.client.request("client.presence", { foreground: false });
    await startSession(t, "hola");
    const answer = t.runtime.last.ask("Bash", { command: "ls" });
    const req = await t.client.waitFor("permission.requested");
    await t.client.request("permission.respond", { requestId: req.requestId, decision: "allow" });
    expect((await answer).behavior).toBe("allow");
    await Bun.sleep(20);
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual(["[push] un transporte falló", "[push] un transporte falló"]);
    warn.mockRestore();
    expect(await t.client.request("personas.list")).toBeArray();
  });

  test("POST /push/permission con JSON inválido o sin los campos: 400; GET: 404", async () => {
    const t = await withPush();
    const post = (body: string) => fetch(httpUrl(t), { method: "POST", body });
    expect((await post("{no es json")).status).toBe(400);
    expect((await post("null")).status).toBe(400);
    expect((await post('{"requestId":"r"}')).status).toBe(400);
    expect((await fetch(httpUrl(t))).status).toBe(404);
  });

  test("un GET fuera de la API cae en la web (0054 0.2): 503 sin dist", async () => {
    const t = await start({ webDir: join(tmpdir(), "potion-webdist-no-existe") });
    expect((await fetch(httpUrl(t, "/otra-cosa"))).status).toBe(503);
  });
});

describe("sad paths: configuración", () => {
  function homeWith(yaml: string) {
    const home = mkdtempSync(join(tmpdir(), "potion-cfg-"));
    writeFileSync(join(home, "config.yaml"), yaml);
    return { POTION_HOME: home };
  }

  test("topic de push inválido: falla al arrancar nombrando el campo", () => {
    const env = homeWith("push:\n  ntfyUrl: https://ntfy.sh\n  topic: corto\n  hubUrl: http://100.1.1.1:7317\n");
    expect(() => loadConfig(env)).toThrow(ConfigError);
    expect(() => loadConfig(env)).toThrow(/push\.topic: topic of 16 to 64 characters/);
  });

  test("YAML roto, tipos incorrectos y campos que faltan: mensaje legible con la ruta del archivo", () => {
    expect(() => loadConfig(homeWith("port: [sin cerrar\n  - : :"))).toThrow(/config\.yaml is not valid YAML/);
    expect(() => loadConfig(homeWith("port: abc\nmaxConcurrentSessions: 99\n"))).toThrow(/port: .*maxConcurrentSessions: /);
    expect(() => loadConfig(homeWith("push:\n  topic: abcdefghijklmnop\n"))).toThrow(/push\.ntfyUrl/);
  });

  test("sin config.yaml o vacío: valores por defecto", () => {
    expect(loadConfig({ POTION_HOME: mkdtempSync(join(tmpdir(), "potion-cfg-")) }).port).toBe(7317);
    expect(loadConfig(homeWith("")).maxConcurrentSessions).toBe(2);
  });
});

function trySymlink(target: string, path: string): boolean {
  try {
    symlinkSync(target, path);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EPERM") return false;
    throw err;
  }
}
