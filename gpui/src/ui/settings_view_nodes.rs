//! SettingsView handlers for «Machines»: create a pairing PIN for a node and remove one.
use crate::ui::settings_nodes::NodesHost;
use crate::ui::settings_view::SettingsView;
use gpui_kit::Context;

impl NodesHost for SettingsView {
    fn on_pair_node(&mut self, cx: &mut Context<Self>) {
        let call = self.api.node_pair_create();
        cx.spawn(async move |this, cx| {
            let result = call.await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(info) => {
                        view.node_pair.info = Some(info);
                        view.node_pair.error = None;
                    }
                    Err(error) => view.node_pair.error = Some(error.to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_remove_node(&mut self, node_id: String, cx: &mut Context<Self>) {
        let call = self.api.node_remove(node_id);
        cx.spawn(async move |this, cx| {
            let result = call.await;
            let _ = this.update(cx, |view, cx| {
                view.node_pair.error = result.err().map(|e| e.to_string());
                cx.notify();
            });
        })
        .detach();
    }
}
