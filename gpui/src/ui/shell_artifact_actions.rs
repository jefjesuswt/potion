//! ShellView side of Artifacts: loads the gallery (every project with sessions) and its previews,
//! drives the viewer, and can hand an artifact to its project's shared browser.
use crate::protocol::browser::{Artifact, ArtifactOpenPayload, ArtifactRefPayload, ArtifactThumbnail, BrowserProjectPayload, BrowserState, ARTIFACT_VIEWER};
use crate::state::app_state::AppRoute;
use crate::state::panel_state::RightPanelTab;
use crate::ui::artifacts::ArtifactsHost;
use crate::ui::panel::screen::Screen;
use crate::ui::shell::ShellView;
use gpui_kit::Context;
use std::sync::Arc;

impl ArtifactsHost for ShellView {
    fn on_view_artifact(&mut self, project_dir: String, name: String, cx: &mut Context<Self>) {
        self.state.route = AppRoute::ArtifactView { project_dir: project_dir.clone(), name: name.clone() };
        let viewer = &mut self.state.artifacts.viewer;
        viewer.show_project(ARTIFACT_VIEWER.to_string());
        viewer.error = None;
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let res = client.call::<_, BrowserState>("artifact.view", &ArtifactOpenPayload { project_dir, name }).await;
            let _ = this.update(cx, |v, cx| {
                match res {
                    Ok(s) => {
                        v.state.artifacts.viewer.apply_state(s);
                        v.rewatch(Screen::Viewer);
                    }
                    Err(e) => v.state.artifacts.viewer.error = Some(e.to_string()),
                }
                cx.notify();
            });
        })
        .detach();
        cx.notify();
    }

    fn on_close_artifact(&mut self, cx: &mut Context<Self>) {
        self.show_artifacts(cx);
    }

    /// Goes to the project's latest session, shows its Browser panel and opens the artifact there.
    fn on_open_artifact_in_browser(&mut self, project_dir: String, name: String, cx: &mut Context<Self>) {
        let Some(session) = self.state.sessions.iter().filter(|s| s.project_dir == project_dir).max_by_key(|s| s.updated_at) else {
            return;
        };
        self.state.route = AppRoute::Chat { session_id: Some(session.id.clone()), persona_id: None };
        self.load_session_changes(session.id.clone(), cx);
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
                    v.rewatch(Screen::Panel);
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

    /// `artifacts.list` for every project folder that has sessions, then the missing previews.
    fn load_artifact_library(&mut self, cx: &mut Context<Self>) {
        let mut dirs: Vec<String> = self.state.sessions.iter().map(|s| s.project_dir.clone()).filter(|d| !d.is_empty()).collect();
        dirs.sort();
        dirs.dedup();
        self.state.artifacts.loading = true;
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let mut all = Vec::new();
            for project_dir in dirs {
                if let Ok(list) = client.call::<_, Vec<Artifact>>("artifacts.list", &BrowserProjectPayload { project_dir }).await {
                    all.extend(list);
                }
            }
            let _ = this.update(cx, |v, cx| {
                v.state.artifacts.set_library(all);
                v.load_thumbnails(cx);
                cx.notify();
            });
        })
        .detach();
    }

    /// Previews that are missing or older than the latest version, one request each.
    pub fn load_thumbnails(&mut self, cx: &mut Context<Self>) {
        for (project_dir, name) in self.state.artifacts.stale_thumbs() {
            let client = Arc::clone(&self.client);
            cx.spawn(async move |this, cx| {
                let payload = ArtifactRefPayload { project_dir: project_dir.clone(), name: name.clone() };
                if let Ok(Some(t)) = client.call::<_, Option<ArtifactThumbnail>>("artifact.thumbnail", &payload).await {
                    let _ = this.update(cx, |v, cx| {
                        if let Some(old) = v.state.artifacts.set_thumb((project_dir, name), t.version, &t.data) {
                            cx.drop_image(old, None);
                        }
                        cx.notify();
                    });
                }
            })
            .detach();
        }
    }
}
