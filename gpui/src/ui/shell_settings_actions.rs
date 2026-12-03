//! ShellView side of the settings overlay: sections, appearance, permission replies and local services.
use crate::protocol::models::PermissionDecision;
use crate::protocol::requests::PermissionRespondPayload;
use crate::protocol::search::SearchControlAction;
use crate::state::app_state::SettingsSection;
use crate::ui::permissions::PermissionReplyHost;
use crate::ui::settings::{AppearanceHost, SettingsHost};
use crate::ui::settings_pairing::PairingHost;
use crate::ui::settings_services::LocalServicesHost;
use crate::ui::shell::ShellView;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl SettingsHost for ShellView {
    fn on_select_settings_section(&mut self, section: SettingsSection, cx: &mut Context<Self>) {
        self.state.nav.select_settings_section(section);
        cx.notify();
        if section == SettingsSection::Knowledge {
            self.load_memory(cx);
        } else if section == SettingsSection::Hub {
            self.refresh_search_status(cx);
            PairingHost::on_refresh_pairing(self, cx);
        }
    }

    fn on_close_settings(&mut self, cx: &mut Context<Self>) {
        self.state.nav.close_settings();
        cx.notify();
    }

    fn on_edit_persona_page(&mut self, persona_id: String, cx: &mut Context<Self>) {
        self.state.nav.close_settings();
        self.state.nav.navigate(crate::state::app_state::AppRoute::Personas);
        crate::ui::personas::PersonasHost::on_edit_persona(self, persona_id, cx);
    }
}

impl AppearanceHost for ShellView {
    fn on_set_theme(&mut self, pref: crate::theme::pref::ThemePref, cx: &mut Context<Self>) {
        crate::theme::pref::set(pref);
        self.state.dark_mode = pref.is_dark(cx.window_appearance());
        crate::theme::apply_component_theme(self.state.dark_mode, cx);
        cx.notify();
    }

    fn on_set_language(&mut self, lang: crate::i18n::Lang, window: &mut Window, cx: &mut Context<Self>) {
        crate::i18n::set_lang(lang);
        self.sync_language_placeholders(window, cx);
        cx.notify();
    }

    fn on_set_reduce_motion(&mut self, reduced: bool, cx: &mut Context<Self>) {
        crate::theme::pref::set_reduce_motion(reduced);
        cx.set_reduce_motion(reduced);
        cx.notify();
    }
}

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

impl LocalServicesHost for ShellView {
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
