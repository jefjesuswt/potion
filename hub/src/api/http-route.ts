/** Ruta HTTP simple que el servidor del hub sirve junto al WebSocket. */
export type HttpRoute = {
  method: "GET" | "POST";
  path: string;
  handle(req: Request): Response | Promise<Response>;
};
