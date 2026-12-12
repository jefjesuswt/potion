// Llamadas a herramientas en el chat (ToolRow de Compose + agrupado estilo
// Claude Code): fila plegable «● Bash · git log ›» con icono por tipo y color
// por estado; desde 3 seguidas, un desplegable «Ran N tools»; las de Potion y
// la delegación, como mini card. Nunca JSON crudo.
import type { ReactElement } from "react";
import { Icon, type IconName } from "../kit/Icon.tsx";
import type { FeedItem } from "./transcript.ts";
import { toolInputLines } from "./transcript.ts";
import { groupLabel, groupStatus, miniCard, toolDetail, toolKind, toolName, toolStatus, type ToolKind, type ToolStatus } from "./toolView.ts";

const ICON: Record<ToolKind, IconName> = {
  terminal: "terminal",
  read: "file",
  edit: "edit",
  search: "search",
  web: "globe",
  agent: "user",
  question: "chat",
  potion: "layers",
  other: "settings",
};

function Trail({ status, open }: { status: ToolStatus; open?: boolean }): ReactElement {
  if (status === "running") return <span className="tool__trail">running</span>;
  if (status === "error") return <span className="tool__trail tool__trail--err" data-testid="tool_call_error">error</span>;
  return <Icon name={open ? "chevron-down" : "chevron-right"} size={14} className="tool__chevron" />;
}

/** Una llamada: se despliega para ver lo que recibió y lo que devolvió. */
export function ToolRow({ item, live }: { item: FeedItem; live: boolean }): ReactElement {
  const t = item.tool!;
  const kind = toolKind(t.name);
  const status = toolStatus(t, live);
  const detail = toolDetail(t);
  const input = toolInputLines(t.input).filter((l) => !l.startsWith("questions:"));
  return (
    <details className="tool" data-testid="tool_call" data-status={status} data-kind={kind}>
      <summary className="tool__row">
        <span className="tool__dot" aria-hidden="true" />
        <span className="tool__icon" data-testid="tool_call_icon" data-kind={kind} aria-hidden="true">
          <Icon name={ICON[kind]} size={15} />
        </span>
        <span className="tool__text">
          <span data-testid="tool_call_name">{toolName(t.name)}</span>
          {detail && <span data-testid="tool_call_summary"> · {detail}</span>}
        </span>
        <Trail status={status} />
      </summary>
      <div className="tool__body">
        {input.map((line, n) => (
          <div key={n} className="tool__input" data-testid="tool_call_input">
            {line}
          </div>
        ))}
        {t.output && (
          <pre className={t.isError ? "tool__output tool__output--err" : "tool__output"} data-testid="tool_call_output">
            {t.output}
          </pre>
        )}
      </div>
    </details>
  );
}

/** Racha de llamadas plegada en una fila: «Ran 4 tools · Bash, Read». */
export function ToolGroup({ tools, live }: { tools: FeedItem[]; live: boolean }): ReactElement {
  const status = groupStatus(tools, live);
  const kinds = [...new Set(tools.map((t) => toolKind(t.tool!.name)))].slice(0, 4);
  return (
    <details className="tool tool--group" data-testid="tool_group" data-status={status}>
      <summary className="tool__row">
        <span className="tool__dot" aria-hidden="true" />
        <span className="tool__icons" aria-hidden="true">
          {kinds.map((k) => (
            <Icon key={k} name={ICON[k]} size={15} />
          ))}
        </span>
        <span className="tool__text tool__text--sans">{groupLabel(tools)}</span>
        <Trail status={status} />
      </summary>
      <div className="tool__group-body">
        {tools.map((t) => (
          <ToolRow key={t.key} item={t} live={live} />
        ))}
      </div>
    </details>
  );
}

/** Herramienta de Potion o delegación: mini card con icono, qué hizo y detalle. */
export function ToolMiniCard({ item, live }: { item: FeedItem; live: boolean }): ReactElement | null {
  const t = item.tool!;
  const card = miniCard(t);
  if (!card) return null;
  const kind = toolKind(t.name);
  const status = toolStatus(t, live);
  return (
    <div className="tool-card" data-testid="tool_card" data-status={status} data-kind={kind}>
      <span className="tool-card__icon" aria-hidden="true">
        <Icon name={ICON[kind]} size={16} />
      </span>
      <span className="tool-card__text">
        <span className="tool-card__title">{card.title}</span>
        {card.detail && <span className="tool-card__detail">{card.detail}</span>}
      </span>
      <span className="tool__dot" aria-hidden="true" />
    </div>
  );
}
