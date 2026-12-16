// Pestañas web (navegación corta dentro de una pantalla, p. ej. tablero).
// Estilo por clase; el test tag es libre.
import type { ReactElement } from "react";
import { Icon, type IconName } from "./Icon.tsx";

export function Tabs({
  tabs,
  selected,
  onSelect,
  testid = "kit_tabs",
  className,
}: {
  tabs: Array<{ id: string; label: string; testid?: string; icon?: IconName }>;
  selected: string;
  onSelect: (id: string) => void;
  testid?: string;
  className?: string;
}): ReactElement {
  return (
    <div data-testid={testid} data-component="Tabs" role="tablist" className={["kit-tabs", className].filter(Boolean).join(" ")}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === selected}
          data-testid={t.testid ?? `kit_tab_${t.id}`}
          data-selected={t.id === selected}
          className={t.id === selected ? "kit-tab kit-tab--selected" : "kit-tab"}
          onClick={() => onSelect(t.id)}
        >
          {t.icon && <Icon name={t.icon} size={18} />}
          {t.label}
        </button>
      ))}
    </div>
  );
}
