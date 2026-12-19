// Enlaces firmados aún válidos, por petición: un mensaje que se vuelve a montar
// no parpadea ni pide otro. La firma del hub cambia al reiniciarlo, así que un
// enlace de la caché puede dar 403 aunque no haya caducado: quien lo usa lo
// suelta (`drop`) y pide uno nuevo una sola vez antes de dar el error.
export interface SignedLink {
  url: string;
  expiresAt: number;
}

/** No se reutiliza un enlace al que le queda menos de esto. */
const MARGIN_MS = 60_000;

export class SignedLinkCache {
  private readonly links = new Map<string, SignedLink>();

  constructor(private readonly now: () => number = Date.now) {}

  get(key: string): SignedLink | undefined {
    const hit = this.links.get(key);
    return hit && hit.expiresAt - MARGIN_MS > this.now() ? hit : undefined;
  }

  set(key: string, link: SignedLink): void {
    this.links.set(key, link);
  }

  drop(key: string): void {
    this.links.delete(key);
  }
}

/** Al fallar la carga: si el enlace salía de la caché, se pide otro; si era nuevo, es un error de verdad. */
export function onLinkError(fromCache: boolean): "refresh" | "fail" {
  return fromCache ? "refresh" : "fail";
}
