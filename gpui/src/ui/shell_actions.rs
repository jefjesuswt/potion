use crate::protocol::models::{PermissionDecision, SendMode, SessionSettings, SessionSummary};
use crate::protocol::persona::{SlashCommand, CLAUDE};
use crate::protocol::requests::{
    session_configure_payload, FileMatches, FsFilesPayload, PermissionRespondPayload,
    RuntimeCommandsPayload, SessionIdPayload, SessionInterruptPayload, SessionSendPayload,
    SessionStartPayload,
};
use crate::state::app_state::AppRoute;
use crate::ui::chat::composer::{detect_trigger, ComposerHost, ComposerState};
use crate::ui::chat::feed::ChatFeedHost;
use crate::ui::chat::model_menu::{ModelMenuHost, ModelPickerState};
use crate::ui::settings::SettingsHost;
use crate::ui::shell::ShellView;
use crate::ui::sidebar::SidebarHost;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl SidebarHost for ShellView {
    fn on_toggle_theme(&mut self, cx: &mut Context<Self>) {
        self.state.dark_mode = !self.state.dark_mode;
        crate::theme::apply_component_theme(self.state.dark_mode, cx);
        cx.notify();
    }

    fn on_open_board(&mut self, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Board;
        cx.notify();
        self.load_board(cx);
    }

    fn on_open_personas(&mut self, _window: &mut Window, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Personas;
        cx.notify();
    }

    fn on_open_routines(&mut self, _window: &mut Window, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Routines;
        cx.notify();
        self.load_routines(cx);
    }

    fn on_open_memory(&mut self, _window: &mut Window, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Memory;
        cx.notify();
        self.load_memory(cx);
    }

    fn on_open_settings(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Settings;
        cx.notify();
        self.load_user_profile(window, cx);
        SettingsHost::on_refresh_pairing(self, cx);
    }

    fn on_select_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Chat {
            session_id: None,
            persona_id: Some(persona_id),
        };
        cx.notify();
    }

    fn on_select_session(&mut self, session_id: String, _window: &mut Window, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Chat {
            session_id: Some(session_id.clone()),
            persona_id: None,
        };
        cx.notify();
        self.load_history(session_id, cx);
    }

    fn on_new_debate(&mut self, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Debate { debate_id: None };
        cx.notify();
    }

    fn on_select_debate(&mut self, debate_id: String, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Debate {
            debate_id: Some(debate_id),
        };
        cx.notify();
    }

    fn on_select_task(&mut self, session_id: String, task_id: String, cx: &mut Context<Self>) {
        self.open_task_output(session_id, task_id, cx);
    }
}

impl ChatFeedHost for ShellView {
    fn on_stop_session(&mut self, session_id: String, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |_, _| {
            let _: Result<serde_json::Value, _> =
                client.call("session.stop", &SessionIdPayload { session_id }).await;
        })
        .detach();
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
        if let Some(query) = mention {
            if let Some(dir) = self.state.active_session().map(|s| s.project_dir.clone()).filter(|d| !d.is_empty()) {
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
            let runtime = self.state.active_persona().map(|p| p.runtime.clone()).unwrap_or_else(|| CLAUDE.into());
            let dir = self.state.active_session().map(|s| s.project_dir.clone()).unwrap_or_default();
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

    fn on_send_message(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let text = self.composer.text(cx);
        if text.trim().is_empty() {
            return;
        }
        self.composer.clear(window, cx);
        let client = Arc::clone(&self.client);
        if let Some(session) = self.state.active_session().cloned() {
            cx.spawn(async move |_, _| {
                let payload = SessionSendPayload { session_id: session.id, text, mode: SendMode::Steer };
                let _: Result<serde_json::Value, _> = client.call("session.send", &payload).await;
            })
            .detach();
        } else if let Some(persona) = self.state.active_persona().cloned() {
            cx.spawn(async move |this, cx| {
                let payload = SessionStartPayload {
                    persona_id: persona.id,
                    project_dir: None,
                    title: None,
                    text: Some(text),
                    model: None,
                    effort: None,
                    permission_mode: None,
                };
                if let Ok(s) = client.call::<_, SessionSummary>("session.start", &payload).await {
                    let _ = this.update(cx, |v, cx| {
                        v.state.route = AppRoute::Chat { session_id: Some(s.id.clone()), persona_id: None };
                        v.state.upsert_session(s);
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
