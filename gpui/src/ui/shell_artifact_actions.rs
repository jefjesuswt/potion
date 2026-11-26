//! ShellView side of the Artifacts page: loads every project's artifacts and opens one in its session's browser.
use crate::protocol::browser::{Artifact, ArtifactOpenPayload, BrowserProjectPayload, BrowserState};
use crate::state::app_state::AppRoute;
use crate::state::panel_state::RightPanelTab;
use crate::ui::artifacts::ArtifactsHost;
use crate::ui::shell::ShellView;
use gpui_kit::Context;
use std::sync::Arc;

impl ArtifactsHost for ShellView {
    /// Goes to the project's latest session, shows its Browser panel and opens the artifact there.
    fn on_open_artifact(&mut self, project_dir: String, name: String, cx: &mut Context<Self>) {
        let Some(session) = self.state.sessions.iter().filter(|s| s.project_dir == project_dir).max_by_key(|s| s.updated_at) else {
            return;
        };
        self.state.route = AppRoute::Chat { session_id: Some(session.id.clone()), persona_id: None };
        self.state.panel.tab = RightPanelTab::Browser;
        self.open_browser_pane(false, cx);
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let res = client.call::<_, BrowserState>("artifact.open", &ArtifactOpenPayload { project_dir, name }).await;
            let _ = this.update(cx, |v, cx| {
                if let Ok(s) = res {
                    // `browser.changed` events are newer than this reply: only use it if none came yet.
                    if v.state.panel.browser.state.as_ref().is_none_or(|cur| !cur.running) {
                        v.state.panel.browser.apply_state(s);
                    }
                    v.rewatch_browser();
                }
                cx.notify();
            });
        })
        .detach();
        cx.notify();
    }
}

impl ShellView {
    /// Bottom menu → Artifacts.
    pub fn show_artifacts(&mut self, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Artifacts;
        self.load_artifact_library(cx);
        cx.notify();
    }

    /// `artifacts.list` for every project folder that has sessions, newest version first.
    fn load_artifact_library(&mut self, cx: &mut Context<Self>) {
        let mut dirs: Vec<String> = self.state.sessions.iter().map(|s| s.project_dir.clone()).filter(|d| !d.is_empty()).collect();
        dirs.sort();
        dirs.dedup();
        self.state.panel.browser.library_loading = true;
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let mut all = Vec::new();
            for project_dir in dirs {
                if let Ok(list) = client.call::<_, Vec<Artifact>>("artifacts.list", &BrowserProjectPayload { project_dir }).await {
                    all.extend(list);
                }
            }
            all.sort_by_key(|a| std::cmp::Reverse(a.versions.last().map_or(0, |v| v.created_at)));
            let _ = this.update(cx, |v, cx| {
                v.state.panel.browser.library = all;
                v.state.panel.browser.library_loading = false;
                cx.notify();
            });
        })
        .detach();
    }
}
