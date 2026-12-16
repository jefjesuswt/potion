// Pestaña Changes (DiffView.kt): la rama y los archivos cambiados con +/−; al
// tocar uno, su diff debajo. `changes` nuevo (fin de turno) recarga el abierto.
import { useEffect, useState, type ReactElement } from "react";
import type { ChangedFile } from "../chat/chatTypes.ts";
import type { ChangesState } from "../chat/useWorkspaceChanges.ts";
import { hubRequest } from "../client/hub-request.ts";
import { Button } from "../kit/Button.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { diffBody } from "./diff.ts";
import { DiffStats, PanelSection } from "./PanelSection.tsx";

export const filesLabel = (n: number): string => `${n} ${n === 1 ? "file" : "files"}`;

export function ChangesTab({ sessionId, state }: { sessionId: string; state: ChangesState }): ReactElement {
  const { changes, failed, reload } = state;
  const [open, setOpen] = useState<string | null>(null);
  if (failed) {
    return (
      <div className="panel-error">
        <EmptyHint text="Couldn't load the changes." />
        <Button variant="secondary" testid="changes_retry" onClick={() => void reload()}>Retry</Button>
      </div>
    );
  }
  if (!changes) return <EmptyHint text="Loading changes…" />;
  if (!changes.isGit) return <EmptyHint text="This folder isn't a git repository, so there's nothing to compare." />;
  const files = changes.files ?? [];
  return (
    <PanelSection title={changes.branch ? `Branch · ${changes.branch}` : "Detached HEAD"} trailing={filesLabel(files.length)}>
      {files.length === 0 && <EmptyHint text="No uncommitted changes." />}
      {files.map((f) => (
        <FileRow key={f.path} file={f} sessionId={sessionId} refresh={changes} open={open === f.path} onToggle={() => setOpen(open === f.path ? null : f.path)} />
      ))}
    </PanelSection>
  );
}

function FileRow({
  file,
  sessionId,
  refresh,
  open,
  onToggle,
}: {
  file: ChangedFile;
  sessionId: string;
  refresh: unknown;
  open: boolean;
  onToggle: () => void;
}): ReactElement {
  const cut = file.path.lastIndexOf("/");
  return (
    <div className="change">
      <button type="button" className="change__row" data-testid="change_row" aria-expanded={open} title={file.path} onClick={onToggle}>
        <span className="change__body">
          <span className="change__name">{file.path.slice(cut + 1) || file.path}</span>
          {cut > 0 && <span className="change__dir">{file.path.slice(0, cut)}</span>}
        </span>
        {file.status === "??" && <span className="change__new">new</span>}
        <DiffStats added={file.added} removed={file.removed} />
      </button>
      {open && <FileDiff sessionId={sessionId} path={file.path} refresh={refresh} />}
    </div>
  );
}

function FileDiff({ sessionId, path, refresh }: { sessionId: string; path: string; refresh: unknown }): ReactElement {
  const [diff, setDiff] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    hubRequest<{ diff: string }>("session.diff", { sessionId, path }).then(
      (r) => {
        if (!alive) return;
        setDiff(r.diff);
        setFailed(false);
      },
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [sessionId, path, refresh]);
  if (failed) return <EmptyHint className="change__hint" text="Couldn't load the diff." />;
  if (diff === null) return <EmptyHint className="change__hint" text="Loading…" />;
  const lines = diffBody(diff);
  if (lines.length === 0) return <EmptyHint className="change__hint" text="No textual changes (binary or mode change)." />;
  return (
    <div className="diff" data-testid="file_diff" tabIndex={0} role="region" aria-label={`Diff of ${path}`}>
      <div className="diff__lines">
        {lines.map((l, i) => (
          <div key={i} className={`diff__line diff__line--${l.kind}`}>{l.text || " "}</div>
        ))}
      </div>
    </div>
  );
}
