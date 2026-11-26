/** Ruta HTTP simple que el servidor del hub sirve junto al WebSocket. */
export type HttpRoute = {
  method: "GET" | "POST";
  path: string;
  /** También atiende las rutas que cuelgan de `path` (`/artifacts/...`). */
  prefix?: boolean;
  handle(req: Request): Response | Promise<Response>;
};
