// Tests de render del kit (componentes.md: parámetros y test tags).
// renderToStaticMarkup evita traer un DOM de test: basta con el HTML.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { Badge, Chip } from "./Chip.tsx";
import { Card } from "./Card.tsx";
import { ListRow } from "./ListRow.tsx";
import { Sheet } from "./Sheet.tsx";
import { Tabs } from "./Tabs.tsx";
import { Toast } from "./Toast.tsx";
import { EmptyHint, EmptyState } from "./EmptyState.tsx";
import { Skeleton, Spinner } from "./Spinner.tsx";
import { ErrorBanner } from "./ErrorBanner.tsx";
import { Button } from "./Button.tsx";
import { IconButton } from "./IconButton.tsx";
import { KitPage } from "./KitPage.tsx";

describe("kit", () => {
  test("button: variantes con su test tag y componente", () => {
    for (const v of ["primary", "secondary", "ghost", "danger"] as const) {
      const html = renderToStaticMarkup(<Button variant={v}>{v}</Button>);
      expect(html).toContain(`data-testid="kit_button_${v}"`);
      expect(html).toContain(v === "primary" ? "PrimaryPill" : v === "secondary" ? "SecondaryPill" : v);
    }
    expect(renderToStaticMarkup(<Button disabled>no</Button>)).toContain("disabled");
  });

  test("icon button: tamaño 32 y rellenos, con aria-label", () => {
    const html = renderToStaticMarkup(
      <IconButton label="Star" size={32} fill="surface">
        ★
      </IconButton>,
    );
    expect(html).toContain('aria-label="Star"');
    expect(html).toContain('data-size="32"');
    expect(html).toContain('data-component="IconAction"');
  });

  test("chip: los 5 tonos y 2 tamaños; badge topa en 99+", () => {
    for (const t of ["neutral", "ok", "info", "warn", "err"] as const)
      expect(renderToStaticMarkup(<Chip text={t} tone={t} />)).toContain(`data-tone="${t}"`);
    expect(renderToStaticMarkup(<Chip text="S" size="small" />)).toContain('data-size="small"');
    expect(renderToStaticMarkup(<Badge count={120} />)).toContain("99+");
    expect(renderToStaticMarkup(<Badge count={3} />)).toContain(">3<");
  });

  test("card: tonos surface y selected; list row con partes y densidad", () => {
    expect(renderToStaticMarkup(<Card tone="surface3">x</Card>)).toContain('data-tone="surface3"');
    expect(renderToStaticMarkup(<Card selected>x</Card>)).toContain('data-selected="true"');
    const row = renderToStaticMarkup(
      <ListRow leading="L" title="T" subtitle="S" subtitleTone="warn" trailing="R" density="compact" selected />,
    );
    for (const id of ["kit_list_row", "kit_list_row_leading", "kit_list_row_title", "kit_list_row_subtitle", "kit_list_row_trailing"])
      expect(row).toContain(id);
    expect(row).toContain('data-density="compact"');
  });

  test("sheet con ✕, tabs con selección, toast con deshacer", () => {
    expect(renderToStaticMarkup(<Sheet title="T" onDismiss={() => {}}><p>x</p></Sheet>)).toContain('data-testid="kit_sheet_close"');
    const tabs = renderToStaticMarkup(
      <Tabs tabs={[{ id: "a", label: "A" }]} selected="a" onSelect={() => {}} />,
    );
    expect(tabs).toContain('role="tablist"');
    expect(renderToStaticMarkup(<Toast text="archived" onUndo={() => {}} />)).toContain('data-testid="kit_toast_undo"');
  });

  test("empty, loading y banners con sus test tags", () => {
    expect(renderToStaticMarkup(<EmptyState title="Nada" text="t" />)).toContain("kit_empty_title");
    expect(renderToStaticMarkup(<EmptyHint text="h" />)).toContain("kit_empty_hint");
    expect(renderToStaticMarkup(<Spinner text="Cargando" />)).toContain("kit_spinner_text");
    expect(renderToStaticMarkup(<Skeleton lines={2} />).match(/kit_skeleton_line/g)!.length).toBe(2);
    expect(renderToStaticMarkup(<ErrorBanner tone="err" title="Fallo" text="x" />)).toContain('data-tone="err"');
  });

  test("kit page enseña todas las secciones", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <KitPage />
      </MemoryRouter>,
    );
    for (const s of ["buttons", "chips", "cards", "rows", "tabs", "sheet", "toast", "empty", "loading", "banners"])
      expect(html).toContain(`kit_section_${s}`);
  });
});
