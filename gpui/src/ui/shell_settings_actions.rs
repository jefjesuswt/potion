//! The shell's side of Settings (the `SettingsView` entity: lays it out, opens it, acts on its events)
//! and the one reply to permissions that the chat card and the Permissions page share.
use crate::protocol::models::PermissionDecision;
use crate::protocol::requests::PermissionRespondPayload;
use crate::state::app_state::{AppRoute, SettingsSection};
use crate::ui::permissions::PermissionReplyHost;
use crate::ui::settings_pairing::PairingHost;
use crate::ui::settings_view::{SettingsContext, SettingsEvent};
use crate::ui::shell::ShellView;
use gpui_kit::{AnyElement, Context, IntoElement, Window};
use std::sync::Arc;

impl PermissionReplyHost for ShellView {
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
            let payload = PermissionRespondPayload { request_id, decision, message: None, remember: remember.then_some(true) };
            let _: Result<serde_json::Value, _> = client.call("permission.respond", &payload).await;
        })
        .detach();
    }
}

impl ShellView {
    /// The Settings entity with the section, the persona list, local services and the connection.
    pub(crate) fn show_settings(&mut self, cx: &mut Context<Self>) -> AnyElement {
        let context = SettingsContext {
            personas: self.state.personas.clone(),
            models: self.state.models.clone(),
            services: self.state.services.clone(),
            nodes: self.state.nodes.clone(),
            connection: self.state.connection.clone(),
            active_session: self.state.active_session().map(|s| s.id.clone()),
            dark: self.state.dark_mode,
        };
        self.settings.update(cx, |s, _| s.set_context(context));
        self.settings.clone().into_any_element()
    }

    /// Opens Settings (where it was): focus, USER.md, learnings, the PIN and the search service.
    pub(crate) fn open_settings(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.settings.read(cx).focus.clone().focus(window, cx);
        cx.notify();
        self.settings.update(cx, |s, cx| {
            s.open = true;
            s.load_user_profile(window, cx);
            s.load_memory(cx);
            PairingHost::on_refresh_pairing(s, cx);
        });
        self.refresh_search_status(cx);
    }

    /// What the Settings overlay asks of the rest of the app.
    pub(crate) fn on_settings_event(&mut self, event: &SettingsEvent, cx: &mut Context<Self>) {
        match event {
            SettingsEvent::Close => {}
            SettingsEvent::SelectSection(section) => {
                if *section == SettingsSection::Hub {
                    self.refresh_search_status(cx);
                    self.refresh_deploy(true, cx);
                }
            }
            SettingsEvent::EditPersona(persona_id) => {
                self.state.nav.navigate(AppRoute::Personas);
                self.edit_persona(persona_id.clone(), cx);
            }
            SettingsEvent::Appearance => {
                self.state.dark_mode = crate::theme::pref::current().is_dark(cx.window_appearance());
            }
            SettingsEvent::Language => {}
            SettingsEvent::CheckUpdate => self.refresh_deploy(true, cx),
            SettingsEvent::StartUpdate => self.start_update(cx),
            SettingsEvent::PersonaSaved(summary) => {
                if let Some(p) = std::rc::Rc::make_mut(&mut self.state.personas).iter_mut().find(|p| p.id == summary.id) {
                    *p = summary.clone();
                }
            }
            SettingsEvent::Paired(endpoint) => {
                self.state.services.endpoint_url = Some(endpoint.url.clone());
                self.client.set_endpoint(Some(endpoint.clone()));
            }
            SettingsEvent::StartHub => self.start_local_hub(cx),
            SettingsEvent::StopHub => self.stop_local_hub(cx),
            SettingsEvent::RestartHub => self.restart_local_hub(cx),
            SettingsEvent::Search(action) => self.control_search(*action, cx),
        }
        cx.notify();
    }
}
