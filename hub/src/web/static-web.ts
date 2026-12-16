import { existsSync } from "node:fs";
import { dirname, join, normalize, sep } from "node:path";

/**
 * La web única (docs/web-migration.md §1.2) servida por el propio hub, mismo origen.
 * `GET /` e `index.html` → el `index.html` de `web/dist`; `/assets/*` → ficheros con
 * caché larga; cualquier otro GET no reservado → `index.html` (fallback SPA para
 * `/board`, `/session/<id>`, `/card/<id>`). Sin `dist`: 503 claro; el `/ws` y el
 * resto de rutas no se tocan (devuelven null para que el servidor siga su camino).
 */

// Estilos en línea: xterm.js crea sus propios `<style>` y atributos `style` (tarjeta b01d4c61). Los scripts
// siguen solo desde el hub, y un estilo no puede sacar datos: imágenes y fuentes tampoco salen de él.
export const WEB_CSP = "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'";
export const NOT_BUILT = "Web UI not built. Run `bun run build` in web/";
export const DEV_PORT = 5173;

/** Rutas del hub que nunca sirve la web (el WS, el pairing, adjuntos, push, artefactos…). */
const RESERVED = ["/ws", "/node", "/health", "/pair", "/attachments", "/push", "/artifacts"];

export function isReservedPath(pathname: string): boolean {
  return RESERVED.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function contentTypeFor(pathname: string): string {
  const ext = pathname.slice(pathname.lastIndexOf(".") + 1).toLowerCase();
  switch (ext) {
    case "html": return "text/html; charset=utf-8";
    case "js": case "mjs": return "text/javascript; charset=utf-8";
    case "css": return "text/css; charset=utf-8";
    case "svg": return "image/svg+xml";
    case "png": return "image/png";
    case "jpg": case "jpeg": return "image/jpeg";
    case "ico": return "image/x-icon";
    case "json": case "map": return "application/json; charset=utf-8";
    case "woff2": return "font/woff2";
    case "woff": return "font/woff";
    case "ttf": return "font/ttf";
    default: return "application/octet-stream";
  }
}

/** De dónde salen los ficheros: `POTION_WEB_DIR`, el `web/dist` del repo o junto al binario. */
export function resolveWebDir(): string {
  const env = process.env.POTION_WEB_DIR;
  if (env) return env;
  const fromSource = join(import.meta.dir, "../../../web/dist");
  if (existsSync(fromSource)) return fromSource;
  return join(dirname(process.execPath), "potion-web-dist");
}

export type WebServeOptions = {
  webDir?: string;
  /** `POTION_WEB_DEV=1`: proxy a Vite en vez de leer `dist`. */
  dev?: boolean;
  devPort?: number;
  fetchImpl?: typeof fetch;
  readFile?: (abs: string) => Promise<ArrayBuffer | null>;
};

const defaultRead = async (abs: string): Promise<ArrayBuffer | null> => {
  const f = Bun.file(abs);
  if (!(await f.exists())) return null;
  return f.arrayBuffer();
};

function withCsp(headers: Record<string, string>): Record<string, string> {
  return { "content-security-policy": WEB_CSP, ...headers };
}

/**
 * Atiende una petición HTTP de la web. Devuelve null si no es una ruta web
 * (reservada del hub): el servidor la sigue tratando como antes.
 */
export function createWebHandler(o: WebServeOptions = {}) {
  const webDir = o.webDir ?? resolveWebDir();
  const dev = o.dev ?? process.env.POTION_WEB_DEV === "1";
  const devPort = o.devPort ?? (process.env.POTION_WEB_DEV_PORT ? Number(process.env.POTION_WEB_DEV_PORT) : DEV_PORT);
  const fetchImpl = o.fetchImpl ?? fetch;
  const readFile = o.readFile ?? defaultRead;

  /** Evita `..` fuera de `webDir` (`/assets/../../token`). */
  const safeJoin = (pathname: string): string | null => {
    const abs = normalize(join(webDir, pathname));
    return abs === webDir || abs.startsWith(webDir + sep) ? abs : null;
  };

  const serveIndex = async (): Promise<Response> => {
    const bytes = await readFile(join(webDir, "index.html"));
    if (!bytes) return new Response(NOT_BUILT, { status: 503, headers: withCsp({ "content-type": "text/plain; charset=utf-8", "cache-control": "no-cache" }) });
    return new Response(bytes, { headers: withCsp({ "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" }) });
  };

  return async function handleWeb(req: Request): Promise<Response | null> {
    const url = new URL(req.url, "http://localhost");
    const { pathname } = url;
    if (isReservedPath(pathname)) return null;
    if (req.method !== "GET") return new Response("Not found", { status: 404, headers: withCsp({}) });
    if (dev) {
      try {
        return await fetchImpl(`http://127.0.0.1:${devPort}${pathname}${url.search}`);
      } catch {
        return new Response("Web dev server not reachable (vite en :5173).", { status: 502, headers: withCsp({}) });
      }
    }
    if (pathname === "/" || pathname === "/index.html") return serveIndex();
    if (pathname === "/assets" || pathname.startsWith("/assets/")) {
      const abs = safeJoin(pathname);
      const bytes = abs ? await readFile(abs) : null;
      if (!bytes) return new Response("Not found", { status: 404, headers: withCsp({}) });
      return new Response(bytes, {
        headers: withCsp({ "content-type": contentTypeFor(pathname), "cache-control": "public, max-age=31536000, immutable" }),
      });
    }
    // Fallback SPA: el router de la web decide (`/board`, `/session/<id>`, `/card/<id>`…).
    const abs = safeJoin(pathname);
    const bytes = abs && !pathname.endsWith("/") ? await readFile(abs) : null;
    if (bytes) return new Response(bytes, { headers: withCsp({ "content-type": contentTypeFor(pathname), "cache-control": "no-cache" }) });
    return serveIndex();
  };
}

export type WebHandler = ReturnType<typeof createWebHandler>;
