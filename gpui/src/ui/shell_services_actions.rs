//! Local services actions on `ShellView`: Hub start/stop/restart and SearXNG status/control.
use crate::i18n::tr;
use crate::launch::{read_hub_port, resolve_potion_home};
use crate::protocol::search::{SearchControlAction, SearchControlPayload, SearchServiceState, SearchStatus};
use crate::services::hub_launcher::{hub_port_from_url, spawn_hub, wait_hub_up, wait_port_free};
use crate::state::services_state::HubOp;
use crate::ui::shell::ShellView;
use gpui_kit::Context;
use crate::client::ws::HubClient;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

const RESTART_STOP_TIMEOUT: Duration = Duration::from_secs(10);
const HUB_UP_TIMEOUT: Duration = Duration::from_secs(20);
const SEARCH_SETTLE_POLLS: usize = 15;
const SEARCH_SETTLE_INTERVAL: Duration = Duration::from_millis(700);

/// Launches the hub and reconnects as soon as it listens: retrying earlier fails and leaves the client
/// waiting for its backoff (up to 30 s). Returns an error text if it can't be launched or doesn't come up.
async fn spawn_and_reconnect(client: Arc<HubClient>, cmd: String, home: PathBuf, port: u16) -> Result<(), String> {
    smol::unblock(move || spawn_hub(&cmd, &home)).await.map_err(|e| e.to_string())?;
    if !smol::unblock(move || wait_hub_up(port, HUB_UP_TIMEOUT)).await {
        return Err(tr("The hub didn't start. Check ~/.potion/logs/hub.log.").to_string());
    }
    client.retry_now();
    Ok(())
}

impl ShellView {
    pub fn refresh_search_status(&mut self, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let empty = serde_json::json!({});
            if let Ok(status) = client.call::<_, SearchStatus>("search.status", &empty).await {
                let _ = this.update(cx, |view, cx| {
                    view.state.services.search = Some(status);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    /// Port of the local hub: the one in the endpoint URL, or the one in config.yaml.
    pub(crate) fn local_hub_port(&self, home: &std::path::Path) -> u16 {
        self.state
            .services
            .endpoint_url
            .as_deref()
            .and_then(hub_port_from_url)
            .unwrap_or_else(|| read_hub_port(&home.join("config.yaml")))
    }

    pub(crate) fn local_hub_home(&self) -> PathBuf {
        self.state.services.potion_home.clone().unwrap_or_else(|| resolve_potion_home(None))
    }

    fn fail_hub_op(&mut self, err: String, cx: &mut Context<Self>) {
        self.state.services.hub_op = None;
        self.state.services.error = Some(err);
        cx.notify();
    }

    pub fn start_local_hub(&mut self, cx: &mut Context<Self>) {
        let Some(cmd) = self.state.services.hub_command.clone() else {
            return;
        };
        let home = self.local_hub_home();
        let port = self.local_hub_port(&home);
        self.state.services.hub_op = Some(HubOp::Starting);
        self.state.services.error = None;
        cx.notify();

        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            if let Err(err) = spawn_and_reconnect(client, cmd, home, port).await {
                let _ = this.update(cx, |view, cx| view.fail_hub_op(err, cx));
            }
        })
        .detach();
    }

    pub fn stop_local_hub(&mut self, cx: &mut Context<Self>) {
        self.state.services.hub_op = Some(HubOp::Stopping);
        self.state.services.error = None;
        cx.notify();

        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let empty = serde_json::json!({});
            if let Err(err) = client
                .call::<_, serde_json::Value>("hub.shutdown", &empty)
                .await
            {
                let _ = this.update(cx, |view, cx| {
                    view.state.services.hub_op = None;
                    view.state.services.error = Some(err.to_string());
                    cx.notify();
                });
            }
        })
        .detach();
    }

    pub fn restart_local_hub(&mut self, cx: &mut Context<Self>) {
        let Some(cmd) = self.state.services.hub_command.clone() else {
            return;
        };
        let home = self.local_hub_home();
        let port = self.local_hub_port(&home);
        self.state.services.hub_op = Some(HubOp::Restarting);
        self.state.services.error = None;
        cx.notify();

        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let empty = serde_json::json!({});
            if let Err(err) = client.call::<_, serde_json::Value>("hub.shutdown", &empty).await {
                let _ = this.update(cx, |view, cx| view.fail_hub_op(err.to_string(), cx));
                return;
            }
            if !smol::unblock(move || wait_port_free(port, RESTART_STOP_TIMEOUT)).await {
                let err = tr("Timed out waiting for the hub to stop.").to_string();
                let _ = this.update(cx, |view, cx| view.fail_hub_op(err, cx));
                return;
            }
            if let Err(err) = spawn_and_reconnect(client, cmd, home, port).await {
                let _ = this.update(cx, |view, cx| view.fail_hub_op(err, cx));
            }
        })
        .detach();
    }

    pub fn control_search(&mut self, action: SearchControlAction, cx: &mut Context<Self>) {
        self.state.services.search_busy = true;
        self.state.services.error = None;
        cx.notify();

        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let control = client
                .call::<_, SearchStatus>("search.control", &SearchControlPayload { action })
                .await;
            let mut latest = control.as_ref().ok().cloned();
            if control.is_ok() {
                // The container takes a few seconds to answer after start/stop: poll until it reaches the expected state.
                let empty = serde_json::json!({});
                for _ in 0..SEARCH_SETTLE_POLLS {
                    if latest.as_ref().is_some_and(|s| s.state == expected_search_state(action)) {
                        break;
                    }
                    smol::Timer::after(SEARCH_SETTLE_INTERVAL).await;
                    if let Ok(status) = client.call::<_, SearchStatus>("search.status", &empty).await {
                        latest = Some(status);
                    }
                }
            }
            let _ = this.update(cx, |view, cx| {
                view.state.services.search_busy = false;
                if let Some(status) = latest {
                    view.state.services.search = Some(status);
                }
                view.state.services.error = control.err().map(|e| e.to_string());
                cx.notify();
            });
        })
        .detach();
    }
}

/// State SearXNG should reach after an action.
pub(crate) fn expected_search_state(action: SearchControlAction) -> SearchServiceState {
    match action {
        SearchControlAction::Stop => SearchServiceState::Stopped,
        SearchControlAction::Start | SearchControlAction::Restart => SearchServiceState::Running,
    }
}
