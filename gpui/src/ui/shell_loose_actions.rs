//! ShellView RPC handlers for loose sessions (`loose.runtimes`, `loose.list`, `loose.history`,
//! `loose.continue`). Calls run asynchronously so slow runtimes (opencode CLI) never block the UI.
use crate::protocol::loose::{
    LooseContinueMode, LooseContinuePayload, LooseHistory, LooseHistoryPayload, LooseListPayload,
    LooseRuntime, LooseRuntimeInfo, LooseSession,
};
use crate::protocol::models::SessionSummary;
use crate::state::app_state::AppRoute;
use crate::ui::sessions::loose::LooseSessionsHost;
use crate::ui::shell::ShellView;
use gpui_kit::{AnyElement, Context, IntoElement, Window};
use std::sync::Arc;

impl LooseSessionsHost for ShellView {
    fn on_refresh_loose_sessions(&mut self, cx: &mut Context<Self>) {
        self.load_loose_runtimes(cx);
        self.load_loose_sessions(cx);
    }

    fn on_filter_loose_runtime(&mut self, runtime: Option<LooseRuntime>, cx: &mut Context<Self>) {
        self.state.loose.set_filter(runtime);
        cx.notify();
    }

    fn on_open_loose_session(&mut self, session: LooseSession, cx: &mut Context<Self>) {
        let runtime = session.runtime;
        let id = session.id.clone();
        self.state.loose.open_session(session);
        self.state.route = AppRoute::LooseSessionRead;
        cx.notify();
        self.load_loose_history(runtime, id, cx);
    }

    fn on_back_to_loose_list(&mut self, cx: &mut Context<Self>) {
        self.state.route = AppRoute::LooseSessions;
        cx.notify();
    }

    fn on_continue_loose_session(
        &mut self,
        runtime: LooseRuntime,
        id: String,
        mode: LooseContinueMode,
        cx: &mut Context<Self>,
    ) {
        if let Some(read) = self.state.loose.reading.as_mut() {
            read.continuing = true;
            read.continue_error = None;
        }
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = LooseContinuePayload {
                runtime,
                id: id.clone(),
                mode,
                text: None,
            };
            let res = client.call::<_, SessionSummary>("loose.continue", &payload).await;
            let _ = this.update(cx, |v, cx| {
                match res {
                    Ok(session) => {
                        let sid = session.id.clone();
                        v.state.loose.reading = None;
                        v.state.upsert_session(session);
                        v.state.route = AppRoute::Chat {
                            session_id: Some(sid.clone()),
                            persona_id: None,
                        };
                        v.load_history(sid, cx);
                    }
                    Err(err) => {
                        if let Some(read) = v.state.loose.reading.as_mut() {
                            if read.session.runtime == runtime && read.session.id == id {
                                read.continuing = false;
                                read.continue_error = Some(err.to_string());
                            }
                        }
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_loose_just_read(&mut self, cx: &mut Context<Self>) {
        if let Some(read) = self.state.loose.reading.as_mut() {
            read.read_only_dismissed = true;
        }
        cx.notify();
    }

    fn on_select_new_loose_runtime(&mut self, runtime: LooseRuntime, cx: &mut Context<Self>) {
        self.state.draft_settings = None;
        self.state.route = AppRoute::NewLooseSession {
            runtime: Some(runtime),
        };
        cx.notify();
    }
}

impl ShellView {
    /// Renders `LooseSessions`, `LooseSessionRead` or `NewLooseSession` routes.
    pub fn render_loose_route(&self, window: &Window, cx: &mut Context<Self>) -> AnyElement {
        match self.state.route {
            AppRoute::LooseSessions => {
                let now = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map_or(0, |d| d.as_millis() as i64);
                crate::ui::sessions::loose_list::render_loose_list(
                    &self.state.loose,
                    now,
                    self.state.dark_mode,
                    cx,
                )
                .into_any_element()
            }
            AppRoute::LooseSessionRead => match &self.state.loose.reading {
                Some(read) => {
                    crate::ui::sessions::loose_read::render_loose_read(read, self.state.dark_mode, cx)
                        .into_any_element()
                }
                None => crate::ui::kit::empty_state(
                    "empty_state",
                    Some(crate::i18n::tr("No sessions found on this machine")),
                    "",
                    crate::theme::theme_colors(self.state.dark_mode),
                )
                .into_any_element(),
            },
            AppRoute::NewLooseSession { runtime } => {
                let recent = self.state.recent_folders();
                let draft = crate::ui::chat::new_chat::NewChatDraft {
                    project_dir: self.state.draft_project_dir.as_deref(),
                    settings: self.state.draft_settings.as_ref(),
                    recent_folders: &recent,
                };
                let footer_width = (f32::from(window.viewport_size().width) - 300.0 - 48.0)
                    .clamp(240.0, crate::ui::kit::READING_WIDTH);
                crate::ui::sessions::loose_new::render_new_loose_session(
                    self,
                    &self.state.loose,
                    runtime,
                    &draft,
                    &self.state.models,
                    footer_width,
                    self.state.dark_mode,
                    cx,
                )
                .into_any_element()
            }
            _ => gpui_kit::div().into_any_element(),
        }
    }

    /// Fetches installed runtimes (`loose.runtimes`) independently so filter chips and "New session"
    /// do not wait for slow `loose.list` calls.
    pub fn load_loose_runtimes(&mut self, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let empty = serde_json::json!({});
            if let Ok(runtimes) = client.call::<_, Vec<LooseRuntimeInfo>>("loose.runtimes", &empty).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.loose.runtimes = runtimes;
                    v.state.loose.runtimes_loaded = true;
                    if let AppRoute::NewLooseSession { runtime: None } = v.state.route {
                        v.state.route = AppRoute::NewLooseSession {
                            runtime: v.state.loose.default_runtime(),
                        };
                    }
                    cx.notify();
                });
            }
        })
        .detach();
    }

    /// Reloads all loose sessions (`loose.list`) without blocking the UI thread.
    pub fn load_loose_sessions(&mut self, cx: &mut Context<Self>) {
        self.state.loose.loading = true;
        self.state.loose.error = None;
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let res = client
                .call::<_, Vec<LooseSession>>("loose.list", &LooseListPayload::default())
                .await;
            let _ = this.update(cx, |v, cx| {
                v.state.loose.loading = false;
                match res {
                    Ok(sessions) => {
                        v.state.loose.sessions = sessions;
                        v.state.loose.error = None;
                    }
                    Err(err) => {
                        v.state.loose.error = Some(err.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    /// Loads read-only history (`loose.history`) for the currently opened loose session.
    pub fn load_loose_history(&self, runtime: LooseRuntime, id: String, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = LooseHistoryPayload {
                runtime,
                id: id.clone(),
                limit: Some(200),
                offset: None,
            };
            let res = client.call::<_, LooseHistory>("loose.history", &payload).await;
            let _ = this.update(cx, |v, cx| {
                if let Some(read) = v.state.loose.reading.as_mut() {
                    if read.session.runtime == runtime && read.session.id == id {
                        read.loading = false;
                        match res {
                            Ok(history) => {
                                read.history = Some(history);
                                read.error = None;
                            }
                            Err(err) => {
                                read.error = Some(err.to_string());
                            }
                        }
                        cx.notify();
                    }
                }
            });
        })
        .detach();
    }
}
