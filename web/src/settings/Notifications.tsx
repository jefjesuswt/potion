// Ajustes → Notifications (notificaciones.md A1–A7). En la WebView Android el
// puente presta el estado real del teléfono y las acciones del servicio 0052;
// en navegador/Tauri no hay notificaciones de sistema y se dice tal cual.
import { useCallback, useEffect, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { bridge } from "../bridge/stub.ts";
import type { NotificationRow } from "../bridge/types.ts";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { ListRow } from "../kit/ListRow.tsx";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import "./settings.css";

export type NotificationAction =
  | "enable"
  | "disable"
  | "test"
  | "retry"
  | "open_settings"
  | "allow_background"
  | "pair";

function Action({ testid, label, onClick }: { testid: string; label: string; onClick: () => void }): ReactElement {
  return (
    <Button variant="secondary" testid={testid} onClick={onClick}>
      {label}
    </Button>
  );
}

export function NotificationsView({
  row,
  onAction,
}: {
  row: NotificationRow;
  onAction: (action: NotificationAction) => void;
}): ReactElement {
  const status = (testid: string, text: string, action?: { id: string; label: NotificationAction; text: string }): ReactElement => (
    <Card testid={testid} className="settings-section">
      <ListRow
        title="Status"
        subtitle={text}
        trailing={action && <Action testid={action.id} label={action.text} onClick={() => onAction(action.label)} />}
      />
    </Card>
  );
  return (
    <main data-testid="settings_section_notifications" className="settings-page">
      <ScreenHeader title="Notifications" back="/settings" />
      {row === "desktop" && (
        <Card className="settings-section">
          <ListRow title="Desktop" subtitle="Desktop notifications are not available yet." />
        </Card>
      )}
      {row === "blocked" &&
        status("notifications_status_blocked", "Android is blocking Potion notifications.", {
          id: "notifications_open_settings",
          label: "open_settings",
          text: "Open Android settings",
        })}
      {row === "unpaired" &&
        status("notifications_status_unpaired", "Pair this phone with your hub first.", {
          id: "notifications_pair",
          label: "pair",
          text: "Pair",
        })}
      {row === "outdated" &&
        status("notifications_status_outdated", "Update the hub to send notifications here.", {
          id: "notifications_retry",
          label: "retry",
          text: "Check again",
        })}
      {row === "off" &&
        status("notifications_status_off", "Potion isn't listening for notifications.", {
          id: "notifications_enable",
          label: "enable",
          text: "Turn on notifications",
        })}
      {row === "hub_down" &&
        status("notifications_status_hub_down", "Can't reach the hub.", {
          id: "notifications_retry",
          label: "retry",
          text: "Check again",
        })}
      {row === "battery" &&
        status("notifications_status_battery", "Android may stop Potion in the background.", {
          id: "notifications_battery",
          label: "allow_background",
          text: "Allow background",
        })}
      {row === "on" && (
        <>
          <Card testid="notifications_status_on" className="settings-section">
            <ListRow
              title="Status"
              subtitle="Notifications are on · connected"
              trailing={
                <Action testid="notifications_test" label="Send test notification" onClick={() => onAction("test")} />
              }
            />
            <ListRow
              title="This phone receives notifications from your hub."
              trailing={<Action testid="notifications_off" label="Turn off" onClick={() => onAction("disable")} />}
            />
          </Card>
        </>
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
    const onResume = (): void => void refresh();
    window.addEventListener("potion:resume", onResume);
    const onVisible = (): void => {
      if (!document.hidden) onResume();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("potion:resume", onResume);
      document.removeEventListener("visibilitychange", onVisible);
    };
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
      <main data-testid="settings_section_notifications" className="settings-page">
        <ScreenHeader title="Notifications" back="/settings" />
        <p>Checking…</p>
      </main>
    );
  }
  return <NotificationsView row={row} onAction={(a) => void action(a)} />;
}
