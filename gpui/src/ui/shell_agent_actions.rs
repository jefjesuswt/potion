//! ShellView side of the Agent tab's "Outputs", "Connectors" and crew (docs/features/panel-agente.md,
//! plan-y-subagentes.md):
//! loads them when a session opens and opens an output in the artifact viewer.
use crate::protocol::browser::{Artifact, BrowserProjectPayload};
use crate::protocol::connectors::McpConnector;
use crate::protocol::crew::SessionCrew;
use crate::protocol::requests::SessionIdPayload;
use crate::ui::artifacts::ArtifactsHost;
use crate::ui::panel::agent::AgentHost;
use crate::ui::shell::ShellView;
use gpui_kit::Context;
use std::sync::Arc;

impl AgentHost for ShellView {
    fn on_open_output(&mut self, project_dir: String, name: String, cx: &mut Context<Self>) {
        self.on_view_artifact(project_dir, name, cx);
    }
}

impl ShellView {
    /// `session.connectors` and the artifacts of the session's folder (`artifacts.list`).
    pub(crate) fn load_agent_extras(&self, session_id: String, cx: &mut Context<Self>) {
        let project_dir = self.state.sessions.iter().find(|s| s.id == session_id).map(|s| s.project_dir.clone()).filter(|d| !d.is_empty());
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = SessionIdPayload { session_id: session_id.clone() };
            if let Ok(list) = client.call::<_, Vec<McpConnector>>("session.connectors", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.panel.connectors.insert(session_id, list);
                    cx.notify();
                });
            }
            if let Ok(crew) = client.call::<_, SessionCrew>("session.crew", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.panel.crew.insert(crew.session_id.clone(), crew);
                    cx.notify();
                });
            }
            let Some(project_dir) = project_dir else { return };
            let payload = BrowserProjectPayload { project_dir: project_dir.clone() };
            if let Ok(list) = client.call::<_, Vec<Artifact>>("artifacts.list", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.artifacts.merge_project(&project_dir, list);
                    cx.notify();
                });
            }
        })
        .detach();
    }
}
