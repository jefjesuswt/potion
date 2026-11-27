use crate::i18n::tr;
use crate::protocol::board_requests::{MemoryProposalResolvePayload, MemoryReflectPayload};
use crate::protocol::memory::{MemoryProposal, MemoryProposalDecision};
use crate::protocol::models::PermissionDecision;
use crate::protocol::persona::UserProfile;
use crate::protocol::requests::PermissionRespondPayload;
use crate::ui::memory::MemoryHost;
use crate::ui::phase4_inputs::{read_input, read_textarea};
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
                        view.state.phase4.upsert_proposal(proposal);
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
}

impl SettingsHost for ShellView {
    fn on_set_language(&mut self, lang: crate::i18n::Lang, cx: &mut Context<Self>) {
        crate::i18n::set_lang(lang);
        cx.notify();
    }

    fn on_select_settings_section(&mut self, section: crate::state::app_state::SettingsSection, cx: &mut Context<Self>) {
        self.state.settings_section = section;
        cx.notify();
    }

    fn on_edit_persona_page(&mut self, persona_id: String, cx: &mut Context<Self>) {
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
        self.state.phase4.user_profile = text.clone();
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let result = client
                .call::<_, serde_json::Value>("user.save", &UserProfile { text })
                .await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(_) => {
                        window.push_notification(Notification::info("USER.md guardado."), cx);
                    }
                    Err(error) => {
                        window.push_notification(Notification::error(error.to_string()), cx);
                        view.state.phase4.pairing_error = Some(error.to_string());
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
    pub fn load_user_profile(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let empty = serde_json::json!({});
            let result = client.call::<_, UserProfile>("user.get", &empty).await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(profile) => {
                        view.state.phase4.user_profile = profile.text.clone();
                        crate::ui::phase4_inputs::write_textarea(
                            &view.phase4_inputs.user_profile,
                            profile.text,
                            window,
                            cx,
                        );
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
}
