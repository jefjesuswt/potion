// Tests de render del kit (componentes.md: parámetros y test tags).
// renderToStaticMarkup evita traer un DOM de test: basta con el HTML.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { Badge, Chip } from "./Chip.tsx";
import { Card } from "./Card.tsx";
import { ListRow } from "./ListRow.tsx";
import { Sheet } from "./Sheet.tsx";
import { clickOnKey } from "./a11y.ts";
import { Tabs } from "./Tabs.tsx";
import { Toast } from "./Toast.tsx";
import { EmptyHint, EmptyState } from "./EmptyState.tsx";
import { Skeleton, Spinner } from "./Spinner.tsx";
import { ErrorBanner } from "./ErrorBanner.tsx";
import { Button } from "./Button.tsx";
import { IconButton } from "./IconButton.tsx";
import { ConnectionBanner } from "./ConnectionBanner.tsx";
import { KitPage } from "./KitPage.tsx";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("kit", () => {
  test("button: variantes con su test tag y componente", () => {
    for (const v of ["primary", "secondary", "ghost", "danger"] as const) {
      const html = renderToStaticMarkup(<Button variant={v}>{v}</Button>);
      expect(html).toContain(`data-testid="kit_button_${v}"`);
      expect(html).toContain(`kit-button kit-button--${v}`);
      expect(html).toContain(v === "primary" ? "PrimaryPill" : v === "secondary" ? "SecondaryPill" : v);
    }
    expect(renderToStaticMarkup(<Button disabled>no</Button>)).toContain("disabled");
  });

  test("icon button: size 32 and fills, with aria-label", () => {
    const html = renderToStaticMarkup(
      <IconButton label="Star" size={32} fill="surface">
        ★
      </IconButton>,
    );
    expect(html).toContain('aria-label="Star"');
    expect(html).toContain('data-size="32"');
    expect(html).toContain('data-component="IconAction"');
  });

  test("chip: all 5 tones and 2 sizes; badge caps at 99+", () => {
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

  test("style does not depend on the test tag: own tag keeps the class", () => {
    const html = renderToStaticMarkup(
      <Button variant="secondary" testid="kit_sheet_open">
        Open sheet
      </Button>,
    );
    expect(html).toContain('data-testid="kit_sheet_open"');
    expect(html).toContain("kit-button kit-button--secondary");
    const chip = renderToStaticMarkup(<Chip text="P" tone="info" testid="persona_chip" />);
    expect(chip).toContain("kit-chip kit-chip--info");
  });

  test("sheet: backdrop + modal dialog with ✕; tabs with selection, toast with undo", () => {
    const sheet = renderToStaticMarkup(
      <Sheet title="T" onDismiss={() => {}}>
        <p>x</p>
      </Sheet>,
    );
    expect(sheet).toContain('data-testid="kit_sheet_close"');
    expect(sheet).toContain("kit-sheet-backdrop");
    expect(sheet).toContain('role="dialog"');
    expect(sheet).toContain('aria-modal="true"');
    expect(sheet).not.toContain("data-focus-guard");
    const trapped = renderToStaticMarkup(<Sheet title="T" onDismiss={() => {}} trapFocus><p>x</p></Sheet>);
    expect(trapped.match(/data-focus-guard/g)).toHaveLength(2);
    const tabs = renderToStaticMarkup(
      <Tabs tabs={[{ id: "a", label: "A" }]} selected="a" onSelect={() => {}} />,
    );
    expect(tabs).toContain('role="tablist"');
    expect(renderToStaticMarkup(<Toast text="archived" onUndo={() => {}} />)).toContain('data-testid="kit_toast_undo"');
  });

  test("empty, loading y banners con sus test tags", () => {
    expect(renderToStaticMarkup(<EmptyState title="Nothing" text="t" />)).toContain("kit_empty_title");
    expect(renderToStaticMarkup(<EmptyHint text="h" />)).toContain("kit_empty_hint");
    expect(renderToStaticMarkup(<Spinner text="Loading" />)).toContain("kit_spinner_text");
    expect(renderToStaticMarkup(<Skeleton lines={2} />).match(/kit_skeleton_line/g)!.length).toBe(2);
    expect(renderToStaticMarkup(<ErrorBanner tone="err" title="Fallo" text="x" />)).toContain('data-tone="err"');
  });

  test("connection banner reutiliza el banner del kit", () => {
    const html = renderToStaticMarkup(
      <ConnectionBanner status={{ kind: "disconnected", attempt: 1, reason: "ejemplo" }} onRetry={() => {}} />,
    );
    expect(html).toContain('data-testid="connection_status"');
    expect(html).toContain("kit-banner kit-banner--warn");
    expect(html).toContain('data-testid="retry_now"');
    expect(
      renderToStaticMarkup(<ConnectionBanner status={{ kind: "connected", attempt: 1 }} onRetry={() => {}} />),
    ).toBe("");
  });

  test("el CSS del kit no se engancha a data-testid", () => {
    const css = readFileSync(join(import.meta.dir, "..", "style.css"), "utf8");
    const kitSection = css.slice(css.indexOf("SOLO por clase"));
    expect(kitSection).not.toContain("[data-testid");
  });

  test("icon button activo se distingue y avisa a AT", () => {
    const html = renderToStaticMarkup(
      <IconButton label="Star" active>
        ★
      </IconButton>,
    );
    expect(html).toContain("kit-iconbutton--active");
    expect(html).toContain('aria-pressed="true"');
  });

  test("pressable row: keyboard button with aria-pressed, no aria-selected", () => {
    const clickable = renderToStaticMarkup(<ListRow title="T" selected onClick={() => {}} />);
    expect(clickable).toContain('role="button"');
    expect(clickable).toContain('aria-pressed="true"');
    expect(clickable).not.toContain("aria-selected");
    const plain = renderToStaticMarkup(<ListRow title="T" selected />);
    expect(plain).toContain('role="listitem"');
    expect(plain).not.toContain("aria-selected");
    expect(plain).not.toContain("aria-pressed");
  });

  test("clickOnKey: Enter y Espacio activan, otras teclas no", () => {
    let calls = 0;
    let prevented = 0;
    const key = (k: string) =>
      ({
        key: k,
        preventDefault: () => {
          prevented++;
        },
      }) as unknown as Parameters<typeof clickOnKey>[0];
    clickOnKey(key("Enter"), () => {
      calls++;
    });
    clickOnKey(key(" "), () => {
      calls++;
    });
    clickOnKey(key("a"), () => {
      calls++;
    });
    expect(calls).toBe(2);
    expect(prevented).toBe(2);
  });

  test("every variant and animated piece has its CSS (ghost, spinner, active)", () => {
    const css = readFileSync(join(import.meta.dir, "..", "style.css"), "utf8");
    // Ghost se distingue de secondary: fondo y borde transparentes.
    expect(css).toContain(".kit-button--ghost");
    // El punto del spinner gira de verdad: tamaño, anillo y animación.
    expect(css).toContain(".kit-spinner__dot");
    expect(css).toContain("@keyframes kit-spin");
    // El active del botón de icono se ve (no como el estado 5: prop sin estilo).
    expect(css).toContain(".kit-iconbutton--active");
  });

  test("kit page shows every section", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <KitPage />
      </MemoryRouter>,
    );
    for (const s of ["buttons", "chips", "cards", "rows", "tabs", "sheet", "toast", "empty", "loading", "banners"])
      expect(html).toContain(`kit_section_${s}`);
  });
});
