use crate::i18n::tr;
use crate::protocol::models::{
    PermissionDecision, SendMode, SessionSettings, SessionState, SessionSummary,
};
use crate::protocol::persona::{SlashCommand, CLAUDE};
use crate::protocol::requests::{
    session_configure_payload, FileMatches, FsFilesPayload, PermissionRespondPayload,
    RuntimeCommandsPayload, SessionIdPayload, SessionInterruptPayload, SessionSendPayload,
    SessionStartPayload,
};
use crate::state::app_state::AppRoute;
use crate::ui::chat::composer::{detect_trigger, ComposerHost, ComposerState};
use crate::ui::chat::feed::ChatFeedHost;
use crate::ui::chat::header::ChatHeaderHost;
use crate::ui::chat::new_chat::NewChatHost;
use crate::ui::chat::stick_to_bottom::StickToBottom;
use crate::ui::panel::PanelHost;
use crate::state::panel_state::RightPanelTab;
use crate::ui::chat::model_menu::{ModelMenuHost, ModelPickerState};
use crate::ui::shell::ShellView;
use gpui_kit::{Context, PathPromptOptions, Window};
use std::sync::Arc;

impl NewChatHost for ShellView {
    fn on_select_new_chat_folder(&mut self, dir: Option<String>, cx: &mut Context<Self>) {
        self.state.draft_project_dir = dir;
        cx.notify();
    }

    fn on_browse_new_chat_folder(&mut self, cx: &mut Context<Self>) {
        let rx = cx.prompt_for_paths(PathPromptOptions {
            files: false,
            directories: true,
            multiple: false,
            prompt: Some(tr("Choose project folder").into()),
        });
        cx.spawn(async move |this, cx| {
            if let Ok(Ok(Some(paths))) = rx.await {
                if let Some(dir) = paths.into_iter().next() {
                    let path_str = dir.to_string_lossy().into_owned();
                    let _ = this.update(cx, |v, cx| {
                        v.state.draft_project_dir = Some(path_str);
                        cx.notify();
                    });
                }
            }
        })
        .detach();
    }
}

impl ChatHeaderHost for ShellView {
    fn panel_tab(&self) -> RightPanelTab {
        self.state.panel.tab
    }

    fn on_toggle_panel_tab(&mut self, tab: RightPanelTab, cx: &mut Context<Self>) {
        let next = if self.state.panel.tab == tab { RightPanelTab::Closed } else { tab };
        PanelHost::on_select_panel_tab(self, next, cx);
    }

    fn on_stop_session(&mut self, session_id: String, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |_, _| {
            let _: Result<serde_json::Value, _> =
                client.call("session.stop", &SessionIdPayload { session_id }).await;
        })
        .detach();
    }
}

impl ChatFeedHost for ShellView {
    fn chat_scroll(&self) -> &StickToBottom {
        &self.chat_scroll
    }

    fn on_chat_scroll_up(&mut self, cx: &mut Context<Self>) {
        if self.chat_scroll.on_scroll_up() {
            cx.notify();
        }
    }

    fn on_jump_to_latest(&mut self, cx: &mut Context<Self>) {
        self.chat_scroll.jump_to_latest();
        cx.notify();
    }

    fn is_tool_expanded(&self, tool_use_id: &str) -> bool {
        self.expanded_tools.contains(tool_use_id)
    }

    fn on_toggle_tool(&mut self, tool_use_id: String, cx: &mut Context<Self>) {
        if !self.expanded_tools.remove(&tool_use_id) {
            self.expanded_tools.insert(tool_use_id);
        }
        cx.notify();
    }

    fn on_interrupt_with_text(&mut self, text: String, cx: &mut Context<Self>) {
        if let Some(session) = self.state.active_session() {
            let client = Arc::clone(&self.client);
            let sid = session.id.clone();
            cx.spawn(async move |_, _| {
                let payload = SessionInterruptPayload { session_id: sid, text: Some(text) };
                let _: Result<serde_json::Value, _> = client.call("session.interrupt", &payload).await;
            })
            .detach();
        }
    }

    fn on_respond_permission(
        &mut self,
        request_id: String,
        decision: PermissionDecision,
        remember: bool,
        cx: &mut Context<Self>,
    ) {
        self.state.remove_permission(&request_id);
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |_, _| {
            let payload = PermissionRespondPayload {
                request_id,
                decision,
                message: None,
                remember: remember.then_some(true),
            };
            let _: Result<serde_json::Value, _> = client.call("permission.respond", &payload).await;
        })
        .detach();
    }
}

impl ModelMenuHost for ShellView {
    fn model_picker(&self) -> &ModelPickerState {
        &self.composer.model_picker
    }

    fn model_picker_mut(&mut self) -> &mut ModelPickerState {
        &mut self.composer.model_picker
    }

    fn on_settings_change(&mut self, next: SessionSettings, cx: &mut Context<Self>) {
        if let Some(session) = self.state.active_session().cloned() {
            let client = Arc::clone(&self.client);
            cx.spawn(async move |this, cx| {
                let payload = session_configure_payload(&session.id, &next);
                if let Ok(updated) = client.call::<_, SessionSummary>("session.configure", &payload).await {
                    let _ = this.update(cx, |v, cx| {
                        v.state.upsert_session(updated);
                        cx.notify();
                    });
                }
            })
            .detach();
        } else {
            self.state.draft_settings = Some(next);
        }
        cx.notify();
    }
}

impl ComposerHost for ShellView {
    fn composer(&self) -> &ComposerState {
        &self.composer
    }

    fn composer_mut(&mut self) -> &mut ComposerState {
        &mut self.composer
    }

    fn on_composer_text_change(&mut self, text: &str, cx: &mut Context<Self>) {
        let (mention, slash) = detect_trigger(text);
        self.composer.mention_query = mention.clone();
        self.composer.slash_query = slash.clone();
        let active_dir = self
            .state
            .active_session()
            .map(|s| s.project_dir.clone())
            .filter(|d| !d.is_empty())
            .or_else(|| self.state.draft_project_dir.clone().filter(|d| !d.is_empty()));
        if let Some(query) = mention {
            if let Some(dir) = active_dir.clone() {
                let client = Arc::clone(&self.client);
                cx.spawn(async move |this, cx| {
                    let payload = FsFilesPayload { dir, query, limit: 15 };
                    if let Ok(res) = client.call::<_, FileMatches>("fs.files", &payload).await {
                        let _ = this.update(cx, |v, cx| {
                            v.composer.file_suggestions = res.files;
                            cx.notify();
                        });
                    }
                })
                .detach();
            }
        } else {
            self.composer.file_suggestions.clear();
        }
        if let Some(q) = slash {
            let runtime = self
                .state
                .active_session()
                .and_then(|s| s.effective_runtime().map(str::to_string))
                .or_else(|| self.state.active_persona().map(|p| p.runtime.clone()))
                .or_else(|| match self.state.route {
                    AppRoute::NewLooseSession { runtime } => runtime
                        .or_else(|| self.state.loose.default_runtime())
                        .map(|r| r.as_str().to_string()),
                    _ => None,
                })
                .unwrap_or_else(|| CLAUDE.into());
            let dir = active_dir.unwrap_or_default();
            let client = Arc::clone(&self.client);
            cx.spawn(async move |this, cx| {
                let payload = RuntimeCommandsPayload { runtime, project_dir: dir };
                if let Ok(cmds) = client.call::<_, Vec<SlashCommand>>("runtime.commands", &payload).await {
                    let filtered = cmds.into_iter().filter(|c| c.name.contains(&q)).collect();
                    let _ = this.update(cx, |v, cx| {
                        v.composer.command_suggestions = filtered;
                        cx.notify();
                    });
                }
            })
            .detach();
        } else {
            self.composer.command_suggestions.clear();
        }
        cx.notify();
    }

    fn on_send_message(&mut self, mode: SendMode, window: &mut Window, cx: &mut Context<Self>) {
        if self.state.active_session().is_some_and(|s| s.state == SessionState::Queued) {
            return;
        }
        let text = self.composer.text(cx);
        if text.trim().is_empty() {
            return;
        }
        self.composer.clear(window, cx);
        let client = Arc::clone(&self.client);
        if let Some(session) = self.state.active_session().cloned() {
            let mode = if session.state.is_busy() { mode } else { SendMode::Steer };
            cx.spawn(async move |_, _| {
                let payload = SessionSendPayload { session_id: session.id, text, mode };
                let _: Result<serde_json::Value, _> = client.call("session.send", &payload).await;
            })
            .detach();
        } else if let Some(persona_id) = self.state.active_persona().map(|p| p.id.clone()).or_else(|| {
            match self.state.route {
                AppRoute::NewLooseSession { runtime } => runtime
                    .or_else(|| self.state.loose.default_runtime())
                    .map(|r| r.persona_id().to_string()),
                _ => None,
            }
        }) {
            let project_dir = self.state.draft_project_dir.clone().filter(|d| !d.is_empty());
            let draft = self.state.draft_settings.clone();
            cx.spawn(async move |this, cx| {
                let payload = SessionStartPayload {
                    persona_id,
                    project_dir,
                    title: None,
                    text: Some(text),
                    model: draft.as_ref().map(|s| s.model.clone()),
                    effort: draft.as_ref().and_then(|s| s.effort),
                    permission_mode: draft.as_ref().map(|s| s.permission_mode),
                };
                if let Ok(s) = client.call::<_, SessionSummary>("session.start", &payload).await {
                    let _ = this.update(cx, |v, cx| {
                        let sid = s.id.clone();
                        v.state.route = AppRoute::Chat { session_id: Some(sid.clone()), persona_id: None };
                        v.state.upsert_session(s);
                        v.load_history(sid, cx);
                        cx.notify();
                    });
                }
            })
            .detach();
        }
        cx.notify();
    }

    fn on_interrupt_session(&mut self, cx: &mut Context<Self>) {
        if let Some(session) = self.state.active_session() {
            let client = Arc::clone(&self.client);
            let sid = session.id.clone();
            cx.spawn(async move |_, _| {
                let _: Result<serde_json::Value, _> =
                    client.call("session.interrupt", &SessionInterruptPayload { session_id: sid, text: None }).await;
            })
            .detach();
        }
    }
}
