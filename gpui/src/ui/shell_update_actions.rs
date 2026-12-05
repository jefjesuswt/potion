//! ShellView side of Settings → Hub → «Version» (docs/features/actualizar.md): asks the hub for its
//! version and `main`, starts an update and follows it every 2 s while it runs.
use crate::protocol::deploy::{DeployInfo, DeployStartPayload};
use crate::ui::shell::ShellView;
use gpui_kit::Context;
use std::sync::Arc;
use std::time::Duration;

const POLL: Duration = Duration::from_secs(2);

impl ShellView {
    /// `deploy.check` (with `git fetch`) or just `deploy.status`; keeps polling while an update runs.
    pub(crate) fn refresh_deploy(&mut self, fetch: bool, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        let method = if fetch { "deploy.check" } else { "deploy.status" };
        cx.spawn(async move |this, cx| {
            let Ok(info) = client.call::<_, DeployInfo>(method, &serde_json::json!({})).await else { return };
            let running = info.running();
            let _ = this.update(cx, |v, cx| {
                v.state.services.deploy = Some(info);
                cx.notify();
            });
            if running {
                cx.background_executor().timer(POLL).await;
                let _ = this.update(cx, |v, cx| v.refresh_deploy(false, cx));
            }
        })
        .detach();
    }

    /// «Update»: `deploy.start`, then follow it.
    pub(crate) fn start_update(&mut self, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let res = client.call::<_, serde_json::Value>("deploy.start", &DeployStartPayload { desktop: false }).await;
            let _ = this.update(cx, |v, cx| {
                match res {
                    Ok(_) => v.state.services.error = None,
                    Err(e) => v.state.services.error = Some(e.to_string()),
                }
                // The script writes its first status a moment later.
                v.refresh_deploy(false, cx);
            });
        })
        .detach();
    }
}
