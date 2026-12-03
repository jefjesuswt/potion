use crate::i18n::{fill, tr};
use crate::protocol::models::PermissionDecision;
use crate::protocol::persona::{PersonaSummary, UserProfile, MEMORY_MAX, USER_MAX};
use crate::protocol::requests::{PermissionRespondPayload, PersonaSavePayload};
use crate::protocol::search::SearchControlAction;
use crate::state::app_state::SettingsSection;
use crate::ui::phase4_inputs::{read_input, read_textarea, write_textarea};
use crate::ui::settings::SettingsHost;
use crate::ui::shell::ShellView;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl SettingsHost for ShellView {
    fn on_set_language(&mut self, lang: crate::i18n::Lang, window: &mut Window, cx: &mut Context<Self>) {
        crate::i18n::set_lang(lang);
        self.sync_language_placeholders(window, cx);
        cx.notify();
    }

    fn on_select_settings_section(&mut self, section: SettingsSection, cx: &mut Context<Self>) {
        self.state.settings_section = section;
        cx.notify();
        if section == SettingsSection::Knowledge {
            self.load_memory(cx);
        } else if section == SettingsSection::Hub {
            self.refresh_search_status(cx);
            SettingsHost::on_refresh_pairing(self, cx);
        }
    }

    fn on_close_settings(&mut self, cx: &mut Context<Self>) {
        self.state.settings_open = false;
        cx.notify();
    }

    fn on_edit_persona_page(&mut self, persona_id: String, cx: &mut Context<Self>) {
        self.state.settings_open = false;
        self.state.route = crate::state::app_state::AppRoute::Personas;
        crate::ui::personas::PersonasHost::on_edit_persona(self, persona_id, cx);
    }

    fn on_set_theme(&mut self, pref: crate::theme::pref::ThemePref, cx: &mut Context<Self>) {
        crate::theme::pref::set(pref);
        self.state.dark_mode = pref.is_dark(cx.window_appearance());
        crate::theme::apply_component_theme(self.state.dark_mode, cx);
        cx.notify();
    }

    fn on_set_reduce_motion(&mut self, reduced: bool, cx: &mut Context<Self>) {
        crate::theme::pref::set_reduce_motion(reduced);
        cx.set_reduce_motion(reduced);
        cx.notify();
    }

    fn settings_inputs(&self) -> &crate::ui::phase4_inputs::Phase4Inputs {
        &self.phase4_inputs
    }

    fn pairing_token(&self) -> Option<String> {
        self.client.current_endpoint().map(|ep| ep.token)
    }

    fn on_save_user(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let text = read_textarea(&self.phase4_inputs.user_profile, cx);
        if text.chars().count() > USER_MAX {
            self.state.phase4.user_error = Some(fill(
                tr("USER.md exceeds {} characters."),
                &[&USER_MAX.to_string()],
            ));
            cx.notify();
            return;
        }
        self.state.phase4.user_profile = text.clone();
        self.state.phase4.user_error = None;
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let result = client
                .call::<_, serde_json::Value>("user.save", &UserProfile { text })
                .await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(_) => {
                        view.state.phase4.user_error = None;
                        window.push_notification(Notification::info(tr("USER.md saved.")), cx);
                    }
                    Err(error) => {
                        window.push_notification(Notification::error(error.to_string()), cx);
                        view.state.phase4.user_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_toggle_persona_memory(&mut self, persona_id: String, window: &mut Window, cx: &mut Context<Self>) {
        if self.state.phase4.knowledge_expanded.as_deref() == Some(persona_id.as_str()) {
            self.state.phase4.knowledge_expanded = None;
            self.state.phase4.knowledge_loading = None;
            self.state.phase4.knowledge_memory_error = None;
            cx.notify();
            return;
        }
        if let Some(cached) = self.state.phase4.persona_profiles.get(&persona_id).cloned() {
            write_textarea(&self.phase4_inputs.knowledge_memory, cached.memory, window, cx);
        }
        self.open_knowledge_persona(persona_id, cx);
    }

    fn on_save_persona_memory(&mut self, persona_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let memory = read_textarea(&self.phase4_inputs.knowledge_memory, cx);
        if memory.chars().count() > MEMORY_MAX {
            self.state.phase4.knowledge_memory_error = Some(fill(
                tr("MEMORY.md exceeds {} characters. Trim it before saving."),
                &[&MEMORY_MAX.to_string()],
            ));
            cx.notify();
            return;
        }
        let Some(mut profile) = self.state.phase4.persona_profiles.get(&persona_id).cloned() else {
            return;
        };
        profile.memory = memory;
        self.state.phase4.knowledge_memory_error = None;
        let saved_profile = profile.clone();
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let payload = PersonaSavePayload { profile, create: false };
            let result = client.call::<_, PersonaSummary>("persona.save", &payload).await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(summary) => {
                        view.state.phase4.persona_profiles.insert(summary.id.clone(), saved_profile);
                        if let Some(p) = view.state.personas.iter_mut().find(|p| p.id == summary.id) {
                            *p = summary;
                        }
                        view.state.phase4.knowledge_memory_error = None;
                        window.push_notification(Notification::info(tr("MEMORY.md saved.")), cx);
                    }
                    Err(error) => {
                        view.state.phase4.knowledge_memory_error = Some(error.to_string());
                        window.push_notification(Notification::error(error.to_string()), cx);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_refresh_pairing(&mut self, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let empty = serde_json::json!({});
            let result = client
                .call::<_, crate::protocol::workspace::PairingInfo>("pairing.info", &empty)
                .await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(info) => {
                        let expires_at = info.expires_at;
                        view.state.phase4.pairing_info = Some(info);
                        view.state.phase4.pairing_error = None;
                        view.schedule_pairing_expiry(expires_at, cx);
                    }
                    Err(error) => {
                        view.state.phase4.pairing_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_pair(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let ws_url = read_input(&self.phase4_inputs.pairing_ws, cx);
        let pin = read_input(&self.phase4_inputs.pairing_pin, cx);
        if ws_url.trim().is_empty() || pin.trim().is_empty() {
            self.state.phase4.pairing_error =
                Some(tr("Enter the WebSocket URL and the PIN.").to_string());
            cx.notify();
            return;
        }
        cx.spawn_in(window, async move |this, cx| {
            let url = ws_url.clone();
            let result = smol::unblock(move || crate::client::http::exchange_pin(&url, &pin)).await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(endpoint) => {
                        view.state.services.endpoint_url = Some(endpoint.url.clone());
                        view.client.set_endpoint(Some(endpoint));
                        view.state.phase4.pairing_error = None;
                        window.push_notification(Notification::info("Emparejado."), cx);
                    }
                    Err(error) => {
                        view.state.phase4.pairing_error = Some(error);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_respond_permission(
        &mut self,
        request_id: String,
        decision: PermissionDecision,
        cx: &mut Context<Self>,
    ) {
        self.respond_permission(request_id, decision, false, cx);
    }

    fn on_start_hub(&mut self, cx: &mut Context<Self>) {
        self.start_local_hub(cx);
    }

    fn on_stop_hub(&mut self, cx: &mut Context<Self>) {
        self.stop_local_hub(cx);
    }

    fn on_restart_hub(&mut self, cx: &mut Context<Self>) {
        self.restart_local_hub(cx);
    }

    fn on_control_search(&mut self, action: SearchControlAction, cx: &mut Context<Self>) {
        self.control_search(action, cx);
    }
}

impl ShellView {
    /// Answers a pending permission (chat card or Settings list); `remember` keeps the rule for the session.
    pub(crate) fn respond_permission(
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
            let payload = PermissionRespondPayload { request_id, decision, message: None, remember: remember.then_some(true) };
            let _: Result<serde_json::Value, _> = client.call("permission.respond", &payload).await;
        })
        .detach();
    }

    /// Counts down the displayed PIN expiry and requests a fresh PIN as soon as it expires.
    pub(crate) fn schedule_pairing_expiry(&mut self, expires_at: i64, cx: &mut Context<Self>) {
        let now_ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_millis() as i64);
        let mut rem_ms = (expires_at - now_ms).max(0) as u64;
        let task = cx.spawn(async move |this, cx| {
            while rem_ms > 0 {
                let step_ms = if rem_ms < 60_000 { rem_ms.min(1_000) } else { rem_ms.min(30_000) };
                cx.background_executor()
                    .timer(std::time::Duration::from_millis(step_ms))
                    .await;
                rem_ms = rem_ms.saturating_sub(step_ms);
                if rem_ms > 0 && this.update(cx, |_, cx| cx.notify()).is_err() {
                    return;
                }
            }
            let _ = this.update(cx, |view, cx| {
                let still_same = view
                    .state
                    .phase4
                    .pairing_info
                    .as_ref()
                    .is_some_and(|p| p.expires_at == expires_at);
                if !still_same {
                    return;
                }
                let connected = matches!(
                    view.state.connection,
                    crate::client::ConnectionState::Connected { .. }
                );
                if view.state.settings_open
                    && view.state.settings_section == SettingsSection::Hub
                    && connected
                {
                    SettingsHost::on_refresh_pairing(view, cx);
                } else {
                    view.state.phase4.pairing_info = None;
                    cx.notify();
                }
            });
        });
        self.pairing_timer = Some(task);
    }
}
