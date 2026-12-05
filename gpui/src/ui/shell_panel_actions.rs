use crate::protocol::board::Card;
use crate::protocol::board_requests::{
    TaskOutputPayload, TerminalInputPayload, TerminalOpenPayload,
};
use crate::protocol::models::{
    ClonedRepo, FolderListing, GithubRepo, NoticeLevel, SessionSummary,
};
use crate::protocol::requests::{
    FsHealthPayload, FsListPayload, GithubClonePayload, SessionDiffPayload, SessionIdPayload,
    SessionStartPayload,
};
use crate::protocol::terminal::{BackgroundTask, TaskOutput, TerminalInfo};
use crate::protocol::workspace::{FileDiff, RepoHealth, WorkspaceChanges};
use crate::state::panel_state::{harden_repo_card_payload, RightPanelTab};
use crate::ui::panel::changes::ChangesHost;
use crate::ui::panel::environment::EnvironmentHost;
use crate::ui::panel::terminal::TerminalHost;
use crate::ui::panel::PanelHost;
use crate::ui::shell::ShellView;
use gpui_kit::component::notification::Notification;
use gpui_kit::{Context, FocusHandle};
use std::sync::Arc;

impl PanelHost for ShellView {
    fn on_select_panel_tab(&mut self, tab: RightPanelTab, cx: &mut Context<Self>) {
        self.state.panel.tab = tab;
        match tab {
            RightPanelTab::Changes => self.on_refresh_changes(cx),
            RightPanelTab::Environment => {
                if self.state.panel.folders.is_none() {
                    self.on_list_folder(None, cx);
                }
                if let Some(dir) = self.state.active_session().map(|s| s.project_dir.clone()).filter(|d| !d.is_empty()) {
                    self.on_check_health(dir, cx);
                }
                self.load_github_repos(cx);
            }
            RightPanelTab::Terminal => {
                if self.state.panel.terminal_id.is_none() || self.state.panel.terminal_ended {
                    self.open_terminal_session(cx);
                }
            }
            RightPanelTab::Agent => self.on_refresh_changes(cx),
            RightPanelTab::Browser => self.open_browser_pane(false, cx),
            RightPanelTab::Closed => {}
        }
        cx.notify();
    }
}

impl ChangesHost for ShellView {
    fn on_refresh_changes(&mut self, cx: &mut Context<Self>) {
        let Some(sid) = self.state.active_session().map(|s| s.id.clone()) else {
            return;
        };
        self.load_session_changes(sid, cx);
    }

    fn on_select_diff(&mut self, path: String, cx: &mut Context<Self>) {
        let Some(sid) = self.state.active_session().map(|s| s.id.clone()) else {
            return;
        };
        self.state.panel.selected_diff_path = Some(path.clone());
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = SessionDiffPayload { session_id: sid, path };
            if let Ok(diff) = client.call::<_, FileDiff>("session.diff", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.panel.diff_text = Some(diff.diff);
                    cx.notify();
                });
            }
        })
        .detach();
    }
}

impl EnvironmentHost for ShellView {
    fn on_list_folder(&mut self, path: Option<String>, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        // The folder browser of a new loose session looks on the machine chosen for it.
        let node_id = match self.state.nav.route() {
            crate::state::app_state::AppRoute::NewLooseSession { .. } => self.state.nav.draft_node_id().map(str::to_string),
            _ => None,
        };
        cx.spawn(async move |this, cx| {
            let payload = FsListPayload { path, show_hidden: None, node_id };
            if let Ok(listing) = client.call::<_, FolderListing>("fs.list", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.panel.folders = Some(listing);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_clone_github(&mut self, repo: String, parent_dir: String, cx: &mut Context<Self>) {
        if parent_dir.is_empty() {
            return;
        }
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = GithubClonePayload { repo, parent_dir };
            if let Ok(cloned) = client.call::<_, ClonedRepo>("github.clone", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.on_list_folder(Some(cloned.path), cx);
                });
            }
        })
        .detach();
    }

    fn on_check_health(&mut self, dir: String, cx: &mut Context<Self>) {
        self.state.panel.health_loading = true;
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let res = client.call::<_, RepoHealth>("fs.health", &FsHealthPayload { dir }).await;
            let _ = this.update(cx, |v, cx| {
                v.state.panel.health_loading = false;
                if let Ok(health) = res {
                    v.state.panel.repo_health = Some(health);
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_harden_repo(&mut self, health: RepoHealth, cx: &mut Context<Self>) {
        let Some(payload) = harden_repo_card_payload(&health) else {
            return;
        };
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            if let Ok(card) = client.call::<_, Card>("card.create", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.apply_hub_message(crate::protocol::HubMessage::Notice {
                        level: NoticeLevel::Info,
                        message: crate::i18n::fill(crate::i18n::tr("Added to Backlog: «{}»"), &[&card.title]),
                    });
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_open_session_in_dir(&mut self, dir: String, cx: &mut Context<Self>) {
        let Some(persona_id) = self
            .state
            .active_persona()
            .map(|p| p.id.clone())
            .or_else(|| self.state.active_session().map(|s| s.persona_id.clone()))
        else {
            return;
        };
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = SessionStartPayload {
                node_id: None,
                persona_id,
                project_dir: Some(dir),
                title: None,
                text: None,
                model: None,
                effort: None,
                permission_mode: None,
            };
            if let Ok(s) = client.call::<_, SessionSummary>("session.start", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    let sid = s.id.clone();
                    v.state.nav.open_session(sid.clone());
                    v.state.upsert_session(s);
                    v.load_session_changes(sid, cx);
                    cx.notify();
                });
            }
        })
        .detach();
    }
}

impl TerminalHost for ShellView {
    fn terminal_focus(&self) -> &FocusHandle {
        &self.terminal_focus
    }

    fn on_terminal_restart(&mut self, cx: &mut Context<Self>) {
        self.open_terminal_session(cx);
    }

    fn on_terminal_input(&mut self, data: String, cx: &mut Context<Self>) {
        let Some(tid) = self.state.panel.terminal_id.clone() else {
            return;
        };
        let client = Arc::clone(&self.client);
        cx.spawn(async move |_, _| {
            let payload = TerminalInputPayload { terminal_id: tid, data };
            let _: Result<serde_json::Value, _> = client.call("terminal.input", &payload).await;
        })
        .detach();
    }

    fn on_stop_task(&mut self, session_id: String, task_id: String, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = TaskOutputPayload { session_id, task_id };
            if let Ok(task) = client.call::<_, BackgroundTask>("task.stop", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.panel.upsert_task(task);
                    cx.notify();
                });
            }
        })
        .detach();
    }
}

impl ShellView {
    /// Fetches `session.changes` for `session_id` and stores it only if that session is still active.
    pub fn load_session_changes(&self, session_id: String, cx: &mut Context<Self>) {
        self.load_agent_extras(session_id.clone(), cx);
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = SessionIdPayload { session_id: session_id.clone() };
            if let Ok(ch) = client.call::<_, WorkspaceChanges>("session.changes", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    if v.state.active_session().is_some_and(|s| s.id == session_id) {
                        v.state.panel.changes = Some(ch);
                        cx.notify();
                    }
                });
            }
        })
        .detach();
    }

    pub fn load_github_repos(&self, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            if let Ok(repos) = client.call::<_, Vec<GithubRepo>>("github.repos", &serde_json::json!({})).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.panel.github_repos = repos;
                    cx.notify();
                });
            }
        })
        .detach();
    }

    pub fn open_terminal_session(&mut self, cx: &mut Context<Self>) {
        self.state.panel.terminal_error = None;
        let payload = TerminalOpenPayload {
            cols: self.state.panel.cols,
            rows: self.state.panel.rows,
            terminal_id: self.state.panel.terminal_id.clone(),
        };
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let res = client.call::<_, TerminalInfo>("terminal.open", &payload).await;
            let _ = this.update(cx, |v, cx| {
                match res {
                    Ok(info) => v.state.panel.open_terminal(&info),
                    Err(err) => v.state.panel.terminal_error = Some(err.to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }

    pub fn open_task_output(&mut self, session_id: String, task_id: String, cx: &mut Context<Self>) {
        self.state.panel.selected_task = Some((session_id.clone(), task_id.clone()));
        self.state.panel.task_output = None;
        self.state.panel.tab = RightPanelTab::Terminal;
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = TaskOutputPayload { session_id, task_id };
            if let Ok(Some(out)) = client.call::<_, Option<TaskOutput>>("task.output", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.panel.task_output = Some(out);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    pub fn push_notice_text(window: &mut gpui_kit::Window, msg: String, cx: &mut gpui_kit::App) {
        use gpui_kit::component::WindowExt;
        window.push_notification(Notification::info(msg), cx);
    }
}
