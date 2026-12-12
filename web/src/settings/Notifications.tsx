// Ajustes → Notifications (notificaciones.md A1–A7). En la WebView Android el
// puente presta el estado real del teléfono y las acciones del servicio 0052;
// en navegador/Tauri no hay notificaciones de sistema y se dice tal cual.
import { useCallback, useEffect, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { bridge } from "../bridge/stub.ts";
import type { NotificationRow } from "../bridge/types.ts";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";

export type NotificationAction =
  | "enable"
  | "disable"
  | "test"
  | "retry"
  | "open_settings"
  | "allow_background"
  | "pair";

function Button({ testid, onClick, children }: { testid: string; onClick: () => void; children: string }): ReactElement {
  return (
    <button type="button" data-testid={testid} onClick={onClick}>
      {children}
    </button>
  );
}

export function NotificationsView({
  row,
  onAction,
}: {
  row: NotificationRow;
  onAction: (action: NotificationAction) => void;
}): ReactElement {
  return (
    <main data-testid="settings_section_notifications">
      <ScreenHeader title="Notifications" back="/settings" />
      {row === "desktop" && <p>Desktop notifications are not available yet.</p>}
      {row === "blocked" && (
        <section data-testid="notifications_status_blocked">
          <p>Android is blocking Potion notifications.</p>
          <Button testid="notifications_open_settings" onClick={() => onAction("open_settings")}>
            Open Android settings
          </Button>
        </section>
      )}
      {row === "unpaired" && (
        <section data-testid="notifications_status_unpaired">
          <p>Pair this phone with your hub first.</p>
          <Button testid="notifications_pair" onClick={() => onAction("pair")}>Pair</Button>
        </section>
      )}
      {row === "outdated" && (
        <section data-testid="notifications_status_outdated">
          <p>Update the hub to send notifications here.</p>
          <Button testid="notifications_retry" onClick={() => onAction("retry")}>Check again</Button>
        </section>
      )}
      {row === "off" && (
        <section data-testid="notifications_status_off">
          <p>Potion isn't listening for notifications.</p>
          <Button testid="notifications_enable" onClick={() => onAction("enable")}>Turn on notifications</Button>
        </section>
      )}
      {row === "hub_down" && (
        <section data-testid="notifications_status_hub_down">
          <p>Can't reach the hub.</p>
          <Button testid="notifications_retry" onClick={() => onAction("retry")}>Check again</Button>
        </section>
      )}
      {row === "battery" && (
        <section data-testid="notifications_status_battery">
          <p>Android may stop Potion in the background.</p>
          <Button testid="notifications_battery" onClick={() => onAction("allow_background")}>Allow background</Button>
        </section>
      )}
      {row === "on" && (
        <section data-testid="notifications_status_on">
          <p>Notifications are on · connected</p>
          <Button testid="notifications_test" onClick={() => onAction("test")}>Send test notification</Button>
          <p>This phone receives notifications from your hub.</p>
          <Button testid="notifications_off" onClick={() => onAction("disable")}>Turn off</Button>
        </section>
      )}
    </main>
  );
}

export function NotificationsSection(): ReactElement {
  const b = bridge();
  const navigate = useNavigate();
  const [row, setRow] = useState<NotificationRow | null>(null);
  const refresh = useCallback(async (): Promise<void> => {
    if (!b.notifications_status) return setRow("desktop");
    try {
      setRow((await b.notifications_status()).row);
    } catch {
      setRow("hub_down");
    }
  }, [b]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const action = async (a: NotificationAction): Promise<void> => {
    if (a === "pair") return navigate("/settings/hub");
    const fn = {
      enable: b.notifications_enable,
      disable: b.notifications_disable,
      test: b.notifications_test,
      retry: b.notifications_retry,
      open_settings: b.notifications_open_settings,
      allow_background: b.notifications_allow_background,
    }[a];
    await fn?.();
    await refresh();
  };

  if (row === null) {
    return (
      <main data-testid="settings_section_notifications">
        <ScreenHeader title="Notifications" back="/settings" />
        <p>Checking…</p>
      </main>
    );
  }
  return <NotificationsView row={row} onAction={(a) => void action(a)} />;
}
