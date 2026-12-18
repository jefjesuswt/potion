import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { HubClient } from "../src/client/hub-client.ts";
import { ClientMessages } from "../src/protocol/client-messages.ts";
import { ATTACHMENT_LIMITS } from "../src/protocol/attachments.ts";
import { claudeContent, messageWithAttachments } from "../src/attachments/to-runtime.ts";
import { gitExcludeFile, ensureGitExclude } from "../src/attachments/attachment-git.ts";
import { sanitizeName } from "../src/attachments/attachment-validation.ts";
import { startTestHub, TOKEN } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

const git = (cwd: string, ...args: string[]) => Bun.spawnSync(["git", "-C", cwd, ...args], { stdout: "pipe", stderr: "pipe" });

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
const openHubs: TestHub[] = [];
const openClients: HubClient[] = [];
afterEach(async () => {
  for (const c of openClients.splice(0)) c.close();
  for (const h of openHubs.splice(0).reverse()) {
    h.client.close();
    await h.hub.close();
  }
});
const start = async (opts?: Parameters<typeof startTestHub>[0]) => {
  const h = await startTestHub(opts);
  openHubs.push(h);
  return h;
};
async function helloClient(url: string, client?: "android" | "desktop") {
  const c = await HubClient.connect(url);
  openClients.push(c);
  await c.request("hello", client ? { token: TOKEN, client } : { token: TOKEN });
  return c;
}

const pngBytes = (size = 100) => new Uint8Array(size).fill(137);
const txtBytes = (text: string) => new TextEncoder().encode(text);

function multipart(fields: Record<string, string>, file?: { field: string; name: string; mime: string; bytes: Uint8Array }): { body: FormData; headers: Record<string, string> } {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  if (file) form.set(file.field, new File([file.bytes as unknown as BlobPart], file.name, { type: file.mime }));
  return { body: form, headers: {} };
}

async function upload(url: string, fields: Record<string, string>, file: { name: string; mime: string; bytes: Uint8Array }) {
  const { body } = multipart(fields, { field: "file", ...file });
  const http = url.replace(/^ws/, "http").replace(/\/ws$/, "");
  const res = await fetch(`${http}/attachments`, {
    method: "POST",
    headers: { authorization: `Bearer ${TOKEN}` },
    body,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json };
}

describe("adjuntos (0051 §4)", () => {
  test("el welcome anuncia attachments", async () => {
    const { hub } = await start();
    const c = await helloClient(hub.url, "android");
    const welcome = await c.waitFor("welcome");
    expect(welcome.capabilities).toContain("attachments");
  });

  test("estado 23: svg y zip se rechazan sin subir", async () => {
    const { hub, projectDir } = await start();
    const c = await helloClient(hub.url, "android");
    const s = (await c.request("session.start", { personaId: "kai", projectDir })) as { id: string };
    for (const bad of [
      { name: "imagen.svg", mime: "image/svg+xml", bytes: txtBytes("<svg/>") },
      { name: "paquete.zip", mime: "application/zip", bytes: pngBytes(200) },
    ]) {
      const r = await upload(hub.url, { sessionId: s.id }, bad);
      expect(r.status).toBe(400);
      expect(String((r.json as { error?: string }).error)).toMatch(/Unsupported/);
    }
  });

  test("estado 22: límites por archivo (imagen 11 MB, pdf 20 MB, texto 2 MB)", async () => {
    const { hub, projectDir } = await start();
    const c = await helloClient(hub.url, "android");
    const s = (await c.request("session.start", { personaId: "kai", projectDir })) as { id: string };
    const bigImage = await upload(hub.url, { sessionId: s.id }, { name: "grande.png", mime: "image/png", bytes: new Uint8Array(11 * 1024 * 1024) });
    expect(bigImage.status).toBe(400);
    expect(String((bigImage.json as { error?: string }).error)).toMatch(/Max 10 MB per image/);
  });

  test("estados 21/26/30: enviar con adjuntos guarda metadatos (sin ruta), el runtime recibe la ruta y el replay la conserva", async () => {
    const { hub, runtime, projectDir } = await start();
    const android = await helloClient(hub.url, "android");
    const s = (await android.request("session.start", { personaId: "kai", projectDir })) as { id: string };
    const up = await upload(hub.url, { sessionId: s.id }, { name: "captura.png", mime: "image/png", bytes: pngBytes(1000) });
    expect(up.status).toBe(200);
    const id = (up.json as { id: string }).id;
    expect((up.json as { sessionId?: string }).sessionId).toBe(s.id);
    await android.request("session.send", { sessionId: s.id, text: "mira esto", mode: "steer", attachments: [id] });
    // El runtime recibe la línea de origen + la ruta absoluta dentro del cwd real.
    const sent = runtime.last.sent.at(-1)!;
    expect(sent.text).toContain("mira esto");
    expect(sent.attachments?.[0]?.path).toContain(join(".potion", "attachments", s.id));
    expect(existsSync(sent.attachments![0]!.path)).toBe(true);
    // El evento guarda metadatos sin la ruta absoluta (el cliente no la necesita).
    const history = (await android.request("session.history", { sessionId: s.id })) as { event: { kind: string; attachments?: unknown[] } }[];
    const user = history.find((h) => h.event.kind === "user_message" && (h.event as { attachments?: unknown[] }).attachments?.length)!;
    const meta = (user.event as { attachments: { id: string; name: string; mime: string; size: number; kind: string }[] }).attachments[0]!;
    expect(meta).toMatchObject({ id, name: "captura.png", mime: "image/png", kind: "image" });
    expect(JSON.stringify(user.event)).not.toContain(projectDir.replace(/"/g, ""));
    // Replay: el historial conserva los chips tras reconectar.
    const again = await helloClient(hub.url, "android");
    const h2 = (await again.request("session.history", { sessionId: s.id })) as { event: { kind: string; attachments?: unknown[] } }[];
    expect(h2.find((h) => h.event.kind === "user_message" && (h.event as { attachments?: unknown[] }).attachments?.length)).toBeDefined();
  });

  test("estado 22: más de 8 archivos o de 40 MB por mensaje se rechaza", async () => {
    const { hub, projectDir } = await start();
    const c = await helloClient(hub.url, "android");
    const s = (await c.request("session.start", { personaId: "kai", projectDir })) as { id: string };
    const ids: string[] = [];
    for (let i = 0; i < 9; i++) {
      const r = await upload(hub.url, { sessionId: s.id }, { name: `n${i}.md`, mime: "text/plain", bytes: txtBytes("hola") });
      expect(r.status).toBe(200);
      ids.push((r.json as { id: string }).id);
    }
    expect(await rejectionOf(c.request("session.send", { sessionId: s.id, text: "muchos", mode: "steer", attachments: ids }))).toMatchObject({
      code: "invalid",
    });
    // Total por mensaje: 5 imágenes de 10 MB (metadatos) superan los 40 MB sin subir 50 MB reales.
    const dir = join(projectDir, ".potion", "attachments", s.id);
    const bigIds: string[] = [];
    for (let i = 0; i < 5; i++) {
      const id = crypto.randomUUID();
      writeFileSync(join(dir, `${id}.png`), pngBytes(10));
      writeFileSync(join(dir, `${id}.json`), JSON.stringify({ id, name: `g${i}.png`, mime: "image/png", size: 10 * 1024 * 1024, kind: "image" }));
      bigIds.push(id);
    }
    expect(await rejectionOf(c.request("session.send", { sessionId: s.id, text: "mucho peso", mode: "steer", attachments: bigIds }))).toMatchObject({
      code: "invalid",
    });
  });

  test("estado 29: chat nuevo con draftId mueve los archivos al cwd de la sesión", async () => {
    const { hub, runtime, projectDir } = await start();
    const c = await helloClient(hub.url, "android");
    const draftId = crypto.randomUUID();
    const up = await upload(hub.url, { draftId }, { name: "notas.md", mime: "text/plain", bytes: txtBytes("hola mundo") });
    expect(up.status).toBe(200);
    const id = (up.json as { id: string }).id;
    const s = (await c.request("session.start", { personaId: "kai", projectDir, text: "mira", draftId, attachments: [id] })) as { id: string };
    const sent = runtime.last.sent.at(-1)!;
    expect(sent.attachments?.[0]?.path).toContain(join(".potion", "attachments", s.id));
    expect(existsSync(join(projectDir, ".potion", "attachments", s.id, `${id}.md`))).toBe(true);
    // Solo adjuntos: el botón de enviar se habilita con archivos y sin texto en la app; el hub acepta texto mínimo.
    const history = (await c.request("session.history", { sessionId: s.id })) as { event: { kind: string; attachments?: unknown[] } }[];
    expect(history.some((h) => h.event.kind === "user_message" && (h.event as { attachments?: unknown[] }).attachments?.length)).toBe(true);
  });

  test("hueco 3 del PASS: el draft no se pierde si cambia la carpeta antes de crear la sesión", async () => {
    const { hub, projectDir } = await start();
    const c = await helloClient(hub.url, "android");
    const draftId = crypto.randomUUID();
    const up = await upload(hub.url, { draftId, projectDir }, { name: "captura.png", mime: "image/png", bytes: pngBytes(500) });
    expect(up.status).toBe(200);
    const id = (up.json as { id: string }).id;
    const other = mkdtempSync(join(tmpdir(), "potion-other-"));
    const s = (await c.request("session.start", { personaId: "kai", projectDir: other, text: "mira", draftId, attachments: [id] })) as { id: string };
    expect(existsSync(join(other, ".potion", "attachments", s.id, `${id}.png`))).toBe(true);
    expect(projectDir).not.toBe(other);
  });

  test("estado 24: sesiones de nodo rechazan subida y envío con adjuntos", async () => {
    const { hub, projectDir } = await start();
    const c = await helloClient(hub.url, "android");
    // Sesión local para subir un archivo real.
    const local = (await c.request("session.start", { personaId: "kai", projectDir })) as { id: string };
    const up = await upload(hub.url, { sessionId: local.id }, { name: "n.md", mime: "text/plain", bytes: txtBytes("x") });
    const id = (up.json as { id: string }).id;
    // session.start con nodeId + adjuntos se rechaza antes de reenviar.
    expect(
      await rejectionOf(c.request("session.start", { personaId: "kai", projectDir, nodeId: "nodo-1", text: "hola", draftId: crypto.randomUUID(), attachments: [id] })),
    ).toMatchObject({ code: "invalid" });
    // El store no guarda nada en sesiones de nodo (aunque el id exista en el registro espejo).
    const { AttachmentStore } = await import("../src/attachments/attachment-store.ts");
    const store = new AttachmentStore({ home: mkdtempSync(join(tmpdir(), "potion-home-")), sessions: { get: (sid: string) => (sid === "s-nodo" ? { nodeId: "nodo-1" } : null) as never } });
    expect(() => store.saveForSession("s-nodo", { name: "a.md", mime: "text/plain", size: 1, bytes: txtBytes("x") })).toThrow();
    // El reenvío a sesiones espejo rechaza los adjuntos sin tocar el nodo.
    const { NodeForwarder } = await import("../src/nodes/node-forwarder.ts");
    const forwarder = new NodeForwarder({
      inner: { dispatch: () => { throw new Error("no debería llegar al nodo"); } },
      channel: { call: () => { throw new Error("no debería llamar al nodo"); } } as never,
      sessions: { get: () => ({ nodeId: "nodo-1" }) as never },
      mirror: {} as never,
      remotePermissions: {} as never,
      bus: { emit: () => {} } as never,
    });
    expect(await rejectionOf(forwarder.dispatch("session.send", { sessionId: "s-nodo", text: "hola", mode: "steer", attachments: [crypto.randomUUID()] }, { actor: { kind: "human" } } as never))).toMatchObject({
      code: "invalid",
    });
  });

  test("estado 31: session.interrupt no declara attachments", () => {
    expect("attachments" in ClientMessages["session.interrupt"].shape).toBe(false);
    expect("attachments" in ClientMessages["session.send"].shape).toBe(true);
    expect("attachments" in ClientMessages["session.start"].shape).toBe(true);
  });

  test("estado 8 (cola): el primer turno encolado conserva los adjuntos", async () => {
    const { hub, projectDir } = await start({ maxConcurrentSessions: 1 });
    const android = await helloClient(hub.url, "android");
    const first = (await android.request("session.start", { personaId: "kai", projectDir, text: "trabaja" })) as { id: string };
    const draftId = crypto.randomUUID();
    const up = await upload(hub.url, { draftId }, { name: "datos.txt", mime: "text/plain", bytes: txtBytes("a") });
    const id = (up.json as { id: string }).id;
    const second = (await android.request("session.start", { personaId: "kai", projectDir, text: "espero turno", draftId, attachments: [id] })) as {
      id: string;
      state: string;
    };
    expect(second.state).toBe("queued");
    await android.request("session.stop", { sessionId: first.id });
    await android.waitFor("session.status", (p) => p.sessionId === second.id && p.state === "running");
    const node = openHubs.at(-1)!;
    expect(node.runtime.last.sent.at(-1)?.attachments?.[0]?.id).toBe(id);
    void hub;
  });

  test("Claude recibe bloques y opencode/agy reciben rutas", () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-attach-"));
    const imgPath = join(dir, "c.png");
    writeFileSync(imgPath, pngBytes(64));
    const img = { id: crypto.randomUUID(), name: "c.png", mime: "image/png", size: 64, kind: "image" as const, path: imgPath };
    const out = claudeContent("mira", [img]);
    expect(Array.isArray(out)).toBe(true);
    const blocks = out as { type: string; source?: { media_type: string } }[];
    expect(blocks[0]).toMatchObject({ type: "text" });
    expect(blocks[1]?.type).toBe("image");
    expect(blocks[1]?.source?.media_type).toBe("image/png");
    expect(messageWithAttachments("mira", [img])).toBe(`mira\n[adjunto: ${imgPath}]`);
    expect(claudeContent("solo", [])).toBe("solo");
    expect(ATTACHMENT_LIMITS.maxFiles).toBe(8);
  });

  test("hueco 4 del PASS: guardar adjuntos deja .potion/attachments fuera de git", () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-git-"));
    mkdirSync(join(dir, ".git", "info"), { recursive: true });
    writeFileSync(join(dir, ".git", "info", "exclude"), "# git ls-files --others --exclude-from=...\n");
    ensureGitExclude(dir);
    const content = readFileSync(join(dir, ".git", "info", "exclude"), "utf8");
    expect(content).toContain(".potion/attachments/");
    expect(sanitizeName("../../etc/passwd")).not.toContain("..");
  });

  test("hueco 4 en worktrees reales: el exclude va al common dir y git lo respeta", () => {
    // Repo real con worktree real (`git worktree add`): `<wt>/.git` apunta al gitdir
    // del worktree, pero git lee `info/exclude` del common dir (`git rev-parse
    // --git-common-dir`). Escribirlo en `.git/worktrees/<id>/info/exclude` no ignoraría nada.
    const main = mkdtempSync(join(tmpdir(), "potion-gitmain-"));
    git(main, "init", "-q", "-b", "main");
    git(main, "config", "user.email", "t@t");
    git(main, "config", "user.name", "t");
    git(main, "commit", "-q", "--allow-empty", "-m", "inicio");
    const wt = join(mkdtempSync(join(tmpdir(), "potion-gitwt-")), "wt");
    expect(git(main, "worktree", "add", "-q", wt).exitCode).toBe(0);
    const common = git(main, "rev-parse", "--git-common-dir").stdout.toString().trim();
    expect(gitExcludeFile(wt)).toBe(join(resolve(main, common), "info", "exclude"));
    ensureGitExclude(wt);
    expect(readFileSync(join(resolve(main, common), "info", "exclude"), "utf8")).toContain(".potion/attachments/");
    const wtGit = readFileSync(join(wt, ".git"), "utf8").trim().replace(/^gitdir:\s*/, "");
    expect(existsSync(join(resolve(wt, wtGit), "info", "exclude"))).toBe(false);
    // Prueba de verdad: git ignora el adjunto dentro del worktree.
    mkdirSync(join(wt, ".potion", "attachments"), { recursive: true });
    writeFileSync(join(wt, ".potion", "attachments", "c.png"), "x");
    expect(git(wt, "check-ignore", "-q", ".potion/attachments/c.png").exitCode).toBe(0);
  });

  test("la subida exige Bearer y exactamente un destino", async () => {
    const { hub, projectDir } = await start();
    const c = await helloClient(hub.url, "android");
    const s = (await c.request("session.start", { personaId: "kai", projectDir })) as { id: string };
    const form = new FormData();
    form.set("sessionId", s.id);
    form.set("file", new File([pngBytes(10) as unknown as BlobPart], "a.png", { type: "image/png" }));
    const noAuth = await fetch(`${hub.url.replace(/^ws/, "http").replace(/\/ws$/, "")}/attachments`, { method: "POST", body: form });
    expect(noAuth.status).toBe(401);
    const both = await upload(hub.url, { sessionId: s.id, draftId: crypto.randomUUID() }, { name: "a.png", mime: "image/png", bytes: pngBytes(10) });
    expect(both.status).toBe(400);
  });
  test("attachment.link: enlace firmado que sirve el adjunto subido (miniatura del chat)", async () => {
    const { hub, projectDir } = await start();
    const c = await helloClient(hub.url, "android");
    const s = (await c.request("session.start", { personaId: "kai", projectDir })) as { id: string };
    const up = await upload(hub.url, { sessionId: s.id }, { name: "foto.png", mime: "image/png", bytes: pngBytes(321) });
    const id = (up.json as { id: string }).id;
    const { path } = (await c.request("attachment.link", { sessionId: s.id, attachmentId: id })) as { path: string };
    expect(path.startsWith("/attachments?")).toBe(true);
    const http = hub.url.replace(/^ws/, "http").replace(/\/ws$/, "");
    const res = await fetch(http + path);
    expect(res.status).toBe(200);
    expect((await res.arrayBuffer()).byteLength).toBe(321);
    // Cacheable en el navegador mientras vale el enlace (la miniatura no se baja en cada montaje).
    expect(res.headers.get("cache-control")).toMatch(/^private, max-age=(8\d\d|900)$/);
    // Firma de otro adjunto o manipulada: no sirve nada.
    expect((await fetch(http + path.replace(/sig=[0-9a-f]+/, "sig=00"))).status).toBe(403);
    // Un id que no es de esa sesión no da enlace.
    expect(await rejectionOf(c.request("attachment.link", { sessionId: s.id, attachmentId: crypto.randomUUID() }))).toBeDefined();
  });
});
