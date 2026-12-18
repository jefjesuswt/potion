// Imagen del visor de archivos (evidencia, foto adjunta): ajustada al ancho y con zoom (tocarla o el botón);
// ampliada se desplaza dentro de su caja y deja quieto el punto tocado.
import { useLayoutEffect, useRef, useState, type ReactElement } from "react";
import { Icon } from "./Icon.tsx";
import { IconButton } from "./IconButton.tsx";
import { Spinner } from "./Spinner.tsx";

export function ZoomImage({ url, name, onError }: { url: string; name: string; onError: () => void }): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  /** Punto que no se mueve al cambiar el zoom: en pantalla y como fracción de la imagen. */
  const anchor = useRef<{ x: number; y: number; fx: number; fy: number } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [zoomWidth, setZoomWidth] = useState<number | null>(null);

  const toggle = (x: number, y: number) => {
    const el = img.current!;
    const r = el.getBoundingClientRect();
    anchor.current = { x, y, fx: (x - r.left) / r.width, fy: (y - r.top) / r.height };
    // A tamaño real, y al menos al doble: si no, una captura pequeña no crecería.
    setZoomWidth(zoomWidth === null ? Math.max(el.naturalWidth, r.width * 2) : null);
  };
  const toggleCentre = () => {
    const r = box.current!.getBoundingClientRect();
    toggle(r.left + r.width / 2, r.top + r.height / 2);
  };
  useLayoutEffect(() => {
    const a = anchor.current;
    if (!a) return;
    const r = img.current!.getBoundingClientRect();
    box.current!.scrollBy({ left: r.left + a.fx * r.width - a.x, top: r.top + a.fy * r.height - a.y, behavior: "instant" });
  }, [zoomWidth]);

  const zoomed = zoomWidth !== null;
  return (
    <div className="evidence-stage">
      {!loaded && <Spinner testid="evidence_loading" className="evidence-loading" />}
      <div ref={box} className="evidence-image-scroll" data-testid="evidence_image_scroll" hidden={!loaded} tabIndex={0} role="group" aria-label={name}>
        <img
          ref={img}
          data-testid="evidence_image"
          src={url}
          alt={name}
          className={zoomed ? "evidence-image evidence-image--zoomed" : "evidence-image"}
          style={zoomed ? { width: zoomWidth } : undefined}
          onLoad={() => setLoaded(true)}
          onError={onError}
          onClick={(e) => toggle(e.clientX, e.clientY)}
        />
      </div>
      {loaded && (
        <IconButton label={zoomed ? "Zoom out" : "Zoom in"} size={44} fill="surface" testid="evidence_zoom" className="evidence-zoom" onClick={toggleCentre}>
          <Icon name={zoomed ? "zoom-out" : "zoom-in"} size={20} />
        </IconButton>
      )}
    </div>
  );
}
