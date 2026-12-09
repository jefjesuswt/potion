// Pestañas web (navegación corta dentro de una pantalla, p. ej. tablero).
import type { ReactElement } from "react";

export function Tabs({
  tabs,
  selected,
  onSelect,
  testid = "kit_tabs",
}: {
  tabs: Array<{ id: string; label: string; testid?: string }>;
  selected: string;
  onSelect: (id: string) => void;
  testid?: string;
}): ReactElement {
  return (
    <div data-testid={testid} data-component="Tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === selected}
          data-testid={t.testid ?? `kit_tab_${t.id}`}
          data-selected={t.id === selected}
          onClick={() => onSelect(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
