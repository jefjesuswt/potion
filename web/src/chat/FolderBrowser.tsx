// Explorador de carpetas del equipo del hub (FolderBrowserDialog.kt): hoja del
// kit con la ruta en migas (la carpeta actual a la vista), las subcarpetas como
// filas con icono y «Use this folder» elige la carpeta en la que estás.
import { useEffect, useRef, useState, type ReactElement } from "react";
import { Button } from "../kit/Button.tsx";
import { Icon } from "../kit/Icon.tsx";
import { ListRow } from "../kit/ListRow.tsx";
import { Sheet } from "../kit/Sheet.tsx";
import { Spinner } from "../kit/Spinner.tsx";

export interface FolderListing {
  path: string;
  parent: string | null;
  home: string;
  entries: Array<{ name: string; path: string; isGit: boolean }>;
}

/** Migas de una ruta absoluta: «/» y cada carpeta con la ruta a la que lleva. */
export function breadcrumb(path: string): Array<{ label: string; target: string }> {
  const parts = path.split("/").filter(Boolean);
  const out = [{ label: "/", target: "/" }];
  parts.forEach((p, i) => out.push({ label: p, target: `/${parts.slice(0, i + 1).join("/")}` }));
  return out;
}

export function FolderBrowser({
  startPath,
  list,
  onPick,
  onDismiss,
}: {
  startPath: string | null;
  list: (path: string | null) => Promise<FolderListing>;
  onPick: (path: string) => void;
  onDismiss: () => void;
}): ReactElement {
  const [path, setPath] = useState<string | null>(startPath);
  const [listing, setListing] = useState<FolderListing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const crumbs = useRef<HTMLElement>(null);
  // La carpeta actual (el final de la ruta) siempre a la vista, como en Compose.
  useEffect(() => {
    const el = crumbs.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [listing]);
  useEffect(() => {
    let alive = true;
    setError(null);
    list(path)
      .then((l) => alive && setListing(l))
      .catch((e: unknown) => {
        if (!alive) return;
        // La carpeta propuesta ya no existe (o es de otra máquina): se abre en el home.
        if (path !== null && path === startPath) setPath(null);
        else setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, [path, list, startPath]);

  return (
    <Sheet title="Where do we work?" onDismiss={onDismiss} testid="new_chat_browse" className="folder-browser">
      {listing && (
        <nav ref={crumbs} className="folder-browser__crumbs" aria-label="Path" data-testid="new_chat_browse_path">
          {breadcrumb(listing.path).map((c, i) => (
            <span key={c.target} className="folder-browser__crumb-wrap">
              {i > 1 && <span className="folder-browser__sep">/</span>}
              <button
                type="button"
                data-testid={`crumb:${c.target}`}
                className={c.target === listing.path ? "folder-browser__crumb folder-browser__crumb--current" : "folder-browser__crumb"}
                onClick={() => setPath(c.target)}
              >
                {c.label}
              </button>
            </span>
          ))}
        </nav>
      )}
      {error && <p className="folder-browser__error" data-testid="new_chat_browse_error">{error}</p>}
      <div className="folder-browser__list" data-testid="new_chat_browse_list">
        {!listing && !error && <Spinner />}
        {listing?.parent && (
          <ListRow
            leading={<Icon name="folder" size={18} />}
            title=".."
            testid="new_chat_browse_up"
            trailing={<span className="folder-browser__hint">Up one level</span>}
            onClick={() => setPath(listing.parent)}
          />
        )}
        {listing && listing.entries.length === 0 && <p className="folder-browser__empty">No folders here.</p>}
        {listing?.entries.map((e) => (
          <ListRow
            key={e.path}
            leading={<Icon name="folder" size={18} />}
            title={e.name}
            testid="new_chat_browse_entry"
            aria-label={`Open ${e.name}`}
            trailing={e.isGit ? <span className="folder-browser__git">git</span> : undefined}
            onClick={() => setPath(e.path)}
          />
        ))}
      </div>
      <div className="folder-browser__actions">
        <Button variant="ghost" testid="new_chat_browse_cancel" onClick={onDismiss}>
          Cancel
        </Button>
        <Button variant="primary" testid="new_chat_browse_use" disabled={!listing} onClick={() => listing && onPick(listing.path)}>
          Use this folder
        </Button>
      </div>
    </Sheet>
  );
}
