//! ShellView side of pairing: the PIN for a phone (refreshed when it expires) and pairing with another hub.
use crate::i18n::tr;
use crate::state::app_state::SettingsSection;
use crate::ui::phase4_inputs::read_input;
use crate::ui::settings_pairing::PairingHost;
use crate::ui::shell::ShellView;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl PairingHost for ShellView {
    fn pairing_inputs(&self) -> &crate::ui::phase4_inputs::Phase4Inputs {
        &self.phase4_inputs
    }

    fn pairing_token(&self) -> Option<String> {
        self.client.current_endpoint().map(|ep| ep.token)
    }

    fn on_refresh_pairing(&mut self, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let empty = serde_json::json!({});
            let result = client
                .call::<_, crate::protocol::workspace::PairingInfo>("pairing.info", &empty)
                .await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(info) => {
                        let expires_at = info.expires_at;
                        view.state.phase4.pairing_info = Some(info);
                        view.state.phase4.pairing_error = None;
                        view.schedule_pairing_expiry(expires_at, cx);
                    }
                    Err(error) => {
                        view.state.phase4.pairing_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_pair(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let ws_url = read_input(&self.phase4_inputs.pairing_ws, cx);
        let pin = read_input(&self.phase4_inputs.pairing_pin, cx);
        if ws_url.trim().is_empty() || pin.trim().is_empty() {
            self.state.phase4.pairing_error =
                Some(tr("Enter the WebSocket URL and the PIN.").to_string());
            cx.notify();
            return;
        }
        cx.spawn_in(window, async move |this, cx| {
            let url = ws_url.clone();
            let result = smol::unblock(move || crate::client::http::exchange_pin(&url, &pin)).await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(endpoint) => {
                        view.state.services.endpoint_url = Some(endpoint.url.clone());
                        view.client.set_endpoint(Some(endpoint));
                        view.state.phase4.pairing_error = None;
                        window.push_notification(Notification::info("Emparejado."), cx);
                    }
                    Err(error) => {
                        view.state.phase4.pairing_error = Some(error);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }
}

impl ShellView {
    /// Counts down the displayed PIN expiry and requests a fresh PIN as soon as it expires.
    pub(crate) fn schedule_pairing_expiry(&mut self, expires_at: i64, cx: &mut Context<Self>) {
        let now_ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_millis() as i64);
        let mut rem_ms = (expires_at - now_ms).max(0) as u64;
        let task = cx.spawn(async move |this, cx| {
            while rem_ms > 0 {
                let step_ms = if rem_ms < 60_000 { rem_ms.min(1_000) } else { rem_ms.min(30_000) };
                cx.background_executor()
                    .timer(std::time::Duration::from_millis(step_ms))
                    .await;
                rem_ms = rem_ms.saturating_sub(step_ms);
                if rem_ms > 0 && this.update(cx, |_, cx| cx.notify()).is_err() {
                    return;
                }
            }
            let _ = this.update(cx, |view, cx| {
                let still_same = view
                    .state
                    .phase4
                    .pairing_info
                    .as_ref()
                    .is_some_and(|p| p.expires_at == expires_at);
                if !still_same {
                    return;
                }
                let connected = matches!(
                    view.state.connection,
                    crate::client::ConnectionState::Connected { .. }
                );
                if view.state.nav.is_settings_at(SettingsSection::Hub)
                    && connected
                {
                    PairingHost::on_refresh_pairing(view, cx);
                } else {
                    view.state.phase4.pairing_info = None;
                    cx.notify();
                }
            });
        });
        self.pairing_timer = Some(task);
    }
}
