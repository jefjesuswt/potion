import { chmodSync, copyFileSync, existsSync, renameSync } from "node:fs";
import type { HttpRoute } from "../api/http-route.ts";
import { BUILD, isCompiledBinary } from "./build-info.ts";

export const HUB_BINARY_PATH = "/node/hub-binary";

let cachedSha: Promise<string> | null = null;

/** sha256 de este binario (una vez por proceso). */
export function ownBinarySha256(execPath = process.execPath): Promise<string> {
  cachedSha ??= sha256File(execPath);
  return cachedSha;
}

export async function sha256File(path: string): Promise<string> {
  const hasher = new Bun.CryptoHasher("sha256");
  for await (const chunk of Bun.file(path).stream()) hasher.update(chunk);
  return hasher.digest("hex");
}

/** `GET /node/hub-binary` en el hub principal: su propio binario, solo para nodos emparejados. */
export function hubBinaryRoute(authenticate: (token: string) => unknown | null): HttpRoute {
  return {
    method: "GET",
    path: HUB_BINARY_PATH,
    handle(req) {
      const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
      if (!token || !authenticate(token)) return new Response("unauthorized", { status: 401 });
      if (!isCompiledBinary()) return new Response("this hub runs from source", { status: 404 });
      return new Response(Bun.file(process.execPath), {
        headers: { "content-type": "application/octet-stream", "x-potion-commit": BUILD.commit },
      });
    },
  };
}

/** URL del binario del principal, desde la URL con la que se emparejó el nodo (`ws://host:port/ws`). */
export function hubBinaryUrl(mainUrl: string): string {
  const u = new URL(mainUrl);
  u.protocol = u.protocol === "wss:" || u.protocol === "https:" ? "https:" : "http:";
  return `${u.protocol}//${u.host}${HUB_BINARY_PATH}`;
}

/**
 * Nodo: baja el binario del principal, comprueba su sha256 y lo pone en lugar del suyo, dejando el
 * anterior en `<binario>.prev`. No reinicia: eso lo decide quien llama.
 */
export async function installFromMain(o: { url: string; token: string; sha256: string; execPath?: string; fetchImpl?: typeof fetch }): Promise<void> {
  const target = o.execPath ?? process.execPath;
  if (!isCompiledBinary(target)) throw new Error("This hub runs from source: there is no binary to replace.");
  const res = await (o.fetchImpl ?? fetch)(o.url, { headers: { authorization: `Bearer ${o.token}` } });
  if (!res.ok) throw new Error(`The main hub answered ${res.status} for its binary.`);
  const next = `${target}.new`;
  await Bun.write(next, res);
  const got = await sha256File(next);
  if (got !== o.sha256) throw new Error(`Checksum mismatch: expected ${o.sha256.slice(0, 12)}, got ${got.slice(0, 12)}.`);
  chmodSync(next, 0o755);
  if (existsSync(target)) copyFileSync(target, `${target}.prev`);
  renameSync(next, target);
}
