// Filas A1–A7 de notificaciones: el contenedor pide el estado al puente y
// `NotificationsView` pinta cada fila con su test tag. Sin puente, desktop.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { NotificationsView } from "./Notifications.tsx";

const view = (row: Parameters<typeof NotificationsView>[0]["row"]): string =>
  renderToStaticMarkup(
    <MemoryRouter>
      <NotificationsView row={row} onAction={() => {}} />
    </MemoryRouter>,
  );

describe("notifications settings", () => {
  test("desktop says system notifications are not available", () => {
    const html = view("desktop");
    expect(html).toContain("Desktop notifications are not available yet.");
    expect(html).toContain('data-testid="settings_section_notifications"');
  });

  test("A1 on: test and turn off", () => {
    const html = view("on");
    expect(html).toContain('data-testid="notifications_status_on"');
    expect(html).toContain("Notifications are on · connected");
    expect(html).toContain('data-testid="notifications_test"');
    expect(html).toContain('data-testid="notifications_off"');
  });

  test("A2 off: turn on; blocked and battery keep their own action", () => {
    expect(view("off")).toContain('data-testid="notifications_enable"');
    expect(view("blocked")).toContain('data-testid="notifications_open_settings"');
    expect(view("battery")).toContain('data-testid="notifications_battery"');
    expect(view("hub_down")).toContain("reach the hub.");
  });
});
