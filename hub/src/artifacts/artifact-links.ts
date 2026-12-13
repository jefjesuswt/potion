import { existsSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { HttpRoute } from "../api/http-route.ts";
import { DomainError } from "../shared/domain-error.ts";
import { hmacHex, hmacMatches } from "../shared/hmac.ts";
import type { ArtifactStore } from "./artifact-store.ts";

export const ARTIFACTS_PATH = "/artifacts";
const DEFAULT_TTL_MS = 24 * 60 * 60_000;

/**
 * La página no puede hablar con el hub ni con nadie: `sandbox` sin `allow-same-origin` le da un origen
 * opaco (sin cookies ni almacenamiento del hub) y `connect-src 'none'` corta fetch/XHR/WebSocket.
 * Recursos propios (`'self'`), inline y data: sí, para que una página de una sola pieza funcione.
 * `frame-ancestors 'self'`: solo la web del hub (mismo origen) la enmarca en su visor (artifacts.md);
 * ningún otro sitio puede.
 */
export const ARTIFACT_CSP = [
  "sandbox allow-scripts allow-forms allow-modals allow-popups",
  "default-src 'self' 'unsafe-inline' data: blob:",
  "connect-src 'none'",
  "frame-ancestors 'self'",
  "form-action 'none'",
].join("; ");

export type ArtifactLinksDeps = { store: ArtifactStore; secret: string; ttlMs?: number; now?: () => number };

/**
 * Enlaces firmados a una versión de un artefacto, como los de la evidencia (EvidenceLinks), pero con la
 * firma en la ruta: `/artifacts/<exp>.<sig>/<proyecto>/<nombre>/v<N>/<archivo>`. Así las rutas relativas
 * del HTML (`./app.js`) heredan la firma y la página carga sus recursos sin token.
 */
export class ArtifactLinks {
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(private readonly d: ArtifactLinksDeps) {
    this.ttlMs = d.ttlMs ?? DEFAULT_TTL_MS;
    this.now = d.now ?? Date.now;
  }

  /** Ruta relativa al hub de la entrada de esa versión (la última si no se dice). */
  link(projectDir: string, name: string, version?: number): string {
    const a = this.d.store.get(projectDir, name);
    const v = version ?? a.latest;
    this.d.store.versionDir(projectDir, name, v); // falla ya si no existe
    const exp = this.now() + this.ttlMs;
    const key = projectKey(projectDir);
    return `${ARTIFACTS_PATH}/${exp}.${this.sign(key, name, v, exp)}/${key}/${name}/v${v}/${a.entry}`;
  }

  /** De un enlace (ruta o URL completa), qué artefacto abre; null si no es uno nuestro. */
  static parse(url: string): { projectDir: string; name: string; version: number } | null {
    const m = /\/artifacts\/\d+\.[0-9a-f]+\/([A-Za-z0-9_-]+)\/([a-z0-9-]+)\/v(\d+)\//.exec(url);
    if (!m) return null;
    return { projectDir: Buffer.from(m[1]!, "base64url").toString("utf8"), name: m[2]!, version: Number(m[3]) };
  }

  route(): HttpRoute {
    return { method: "GET", path: ARTIFACTS_PATH, prefix: true, handle: (req) => this.serve(new URL(req.url).pathname) };
  }

  private serve(pathname: string): Response {
    const [, , token = "", key = "", name = "", ver = "", ...rest] = pathname.split("/");
    const [exp = "", sig = ""] = token.split(".");
    const version = Number(ver.replace(/^v/, ""));
    const expiresAt = Number(exp);
    if (!key || !name || !Number.isInteger(version) || !Number.isFinite(expiresAt) || !hmacMatches(this.d.secret, payload(key, name, version, expiresAt), sig)) {
      return new Response("Invalid signature.", { status: 403 });
    }
    if (expiresAt < this.now()) return new Response("Link expired.", { status: 410 });
    try {
      const dir = this.d.store.versionDir(Buffer.from(key, "base64url").toString("utf8"), name, version);
      const file = resolve(dir, decodeURIComponent(rest.join("/")) || this.d.store.get(Buffer.from(key, "base64url").toString("utf8"), name).entry);
      const rel = relative(dir, file);
      if (rel.startsWith("..") || isAbsolute(rel)) return new Response("Not found", { status: 404 });
      const target = existsSync(file) && statSync(file).isDirectory() ? join(file, "index.html") : file;
      if (!existsSync(target)) return new Response("Not found", { status: 404 });
      return new Response(Bun.file(target), {
        headers: { "Content-Security-Policy": ARTIFACT_CSP, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" },
      });
    } catch (err) {
      if (err instanceof DomainError) return new Response(err.message, { status: 404 });
      throw err;
    }
  }

  private sign(key: string, name: string, version: number, exp: number): string {
    return hmacHex(this.d.secret, payload(key, name, version, exp));
  }
}

const payload = (key: string, name: string, version: number, exp: number) => `artifact:${key}/${name}/${version}/${exp}`;
const projectKey = (projectDir: string) => Buffer.from(projectDir, "utf8").toString("base64url");
