use crate::i18n::{fill, tr};
use crate::protocol::board_requests::{MemoryProposalResolvePayload, MemoryReflectPayload};
use crate::protocol::memory::{MemoryProposal, MemoryProposalDecision};
use crate::protocol::models::PermissionDecision;
use crate::protocol::persona::{PersonaProfile, PersonaSummary, UserProfile, MEMORY_MAX, USER_MAX};
use crate::protocol::requests::{PermissionRespondPayload, PersonaIdPayload, PersonaSavePayload};
use crate::state::app_state::SettingsSection;
use crate::ui::memory::{is_memory_full_error, MemoryHost};
use crate::ui::phase4_inputs::{read_input, read_textarea, write_textarea};
use crate::ui::settings::SettingsHost;
use crate::ui::shell::ShellView;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl MemoryHost for ShellView {
    fn on_run_reflect(&mut self, cx: &mut Context<Self>) {
        let Some(session_id) = self.state.active_session().map(|s| s.id.clone()) else {
            self.state.phase4.memory_error =
                Some(tr("Open a session with some activity to look for learnings.").to_string());
            cx.notify();
            return;
        };
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let result = client
                .call::<_, Vec<MemoryProposal>>(
                    "memory.reflect",
                    &MemoryReflectPayload { session_id },
                )
                .await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(list) => {
                        for proposal in list {
                            view.state.phase4.upsert_proposal(proposal);
                        }
                        view.state.phase4.memory_error = None;
                    }
                    Err(error) => {
                        view.state.phase4.memory_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_resolve_proposal(
        &mut self,
        proposal_id: String,
        decision: MemoryProposalDecision,
        cx: &mut Context<Self>,
    ) {
        let proposal_persona_id = self
            .state
            .phase4
            .memory_proposals
            .iter()
            .find(|p| p.id == proposal_id)
            .map(|p| p.persona_id.clone());
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = MemoryProposalResolvePayload {
                proposal_id,
                decision,
            };
            let result = client
                .call::<_, MemoryProposal>("memory.proposal.resolve", &payload)
                .await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(proposal) => {
                        let pid = proposal.persona_id.clone();
                        view.state.phase4.upsert_proposal(proposal);
                        view.state.phase4.memory_error = None;
                        if decision == MemoryProposalDecision::Approve
                            && (view.state.phase4.persona_profiles.contains_key(&pid)
                                || view.state.phase4.knowledge_expanded.as_deref() == Some(pid.as_str()))
                        {
                            view.refresh_knowledge_persona(pid, cx);
                        }
                    }
                    Err(error) => {
                        let err_text = error.to_string();
                        if decision == MemoryProposalDecision::Approve
                            && is_memory_full_error(&err_text)
                        {
                            if let Some(pid) = proposal_persona_id {
                                let name = view
                                    .state
                                    .personas
                                    .iter()
                                    .find(|p| p.id == pid)
                                    .map(|p| p.name.clone())
                                    .unwrap_or_else(|| pid.clone());
                                view.state.phase4.memory_error = Some(fill(
                                    tr("MEMORY.md of {} is full: trim it above first"),
                                    &[&name],
                                ));
                                view.open_knowledge_persona(pid, cx);
                                return;
                            }
                        }
                        view.state.phase4.memory_error = Some(err_text);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }
}

impl SettingsHost for ShellView {
    fn on_set_language(&mut self, lang: crate::i18n::Lang, cx: &mut Context<Self>) {
        crate::i18n::set_lang(lang);
        cx.notify();
    }

    fn on_select_settings_section(&mut self, section: SettingsSection, cx: &mut Context<Self>) {
        self.state.settings_section = section;
        cx.notify();
        if section == SettingsSection::Knowledge {
            self.load_memory(cx);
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

    fn settings_inputs(&self) -> &crate::ui::phase4_inputs::Phase4Inputs {
        &self.phase4_inputs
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
                        view.state.phase4.pairing_info = Some(info);
                        view.state.phase4.pairing_error = None;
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
        self.state.remove_permission(&request_id);
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |_, _| {
            let payload = PermissionRespondPayload {
                request_id,
                decision,
                message: None,
                remember: None,
            };
            let _: Result<serde_json::Value, _> =
                client.call("permission.respond", &payload).await;
        })
        .detach();
    }
}

impl ShellView {
    pub fn open_knowledge_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        self.state.phase4.knowledge_expanded = Some(persona_id.clone());
        self.state.phase4.knowledge_memory_error = None;
        if !self.state.phase4.persona_profiles.contains_key(&persona_id) {
            self.state.phase4.knowledge_loading = Some(persona_id.clone());
        }
        cx.notify();
        self.refresh_knowledge_persona(persona_id, cx);
    }

    pub fn refresh_knowledge_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let result = client
                .call::<_, PersonaProfile>("persona.get", &PersonaIdPayload { persona_id: persona_id.clone() })
                .await;
            let _ = this.update_in(cx, |view, window, cx| {
                if view.state.phase4.knowledge_loading.as_deref() == Some(persona_id.as_str()) {
                    view.state.phase4.knowledge_loading = None;
                }
                match result {
                    Ok(profile) => {
                        if view.state.phase4.knowledge_expanded.as_deref() == Some(persona_id.as_str()) {
                            write_textarea(&view.phase4_inputs.knowledge_memory, profile.memory.clone(), window, cx);
                        }
                        view.state.phase4.persona_profiles.insert(persona_id, profile);
                    }
                    Err(error) => {
                        if view.state.phase4.knowledge_expanded.as_deref() == Some(persona_id.as_str()) {
                            view.state.phase4.knowledge_memory_error = Some(error.to_string());
                        }
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    pub fn load_user_profile(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let empty = serde_json::json!({});
            let result = client.call::<_, UserProfile>("user.get", &empty).await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(profile) => {
                        view.state.phase4.user_profile = profile.text.clone();
                        view.state.phase4.user_error = None;
                        write_textarea(
                            &view.phase4_inputs.user_profile,
                            profile.text,
                            window,
                            cx,
                        );
                    }
                    Err(error) => {
                        view.state.phase4.user_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }
}
